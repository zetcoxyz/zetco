// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

interface ISafeToken {
    function balanceOf(address account) external view returns (uint256);
    function transfer(address to, uint256 value) external returns (bool);
    function transferFrom(address from, address to, uint256 value) external returns (bool);
}

/// @title ZetcoSafe
/// @notice One person's savings in ETH and USDG with a 24 hour wait on every withdrawal.
///         Three addresses, fixed for good when the Safe is created:
///           owner     asks for a withdrawal, completes it after 24 hours, or takes the request back;
///           guardian  has one power: end the Safe and send everything in it to the recovery address;
///           recovery  receives that money. It decides nothing.
///         Nobody can change any of the three, the delay or the caps: not the owner, not the guardian, not ZETCO.
/// @dev Asset address(0) means ETH. The caps bind deposits. USDG sent with a bare transfer and ETH forced in cannot be refused by
///      any contract; such money is still withdrawable like the rest.
contract ZetcoSafe {
    struct Request {
        address to;
        uint64 requestedAt;
        uint256 amount;
    }

    uint256 public constant DELAY = 24 hours;
    /// @notice How long a request may be completed once the delay is over. Afterwards it is void, so an old forgotten request
    ///         can never be used to skip the wait.
    uint256 public constant WINDOW = 7 days;
    uint256 public constant MAX_ETH = 0.25 ether;
    uint256 public constant MAX_USDG = 500e6;
    address private constant ETH = address(0);

    address public immutable owner;
    address public immutable guardian;
    address public immutable recovery;
    address public immutable usdg;

    bool public guardianConfirmed;
    bool public recoveryConfirmed;
    bool public closed;
    uint8 private lock = 1;
    mapping(address asset => Request) private requests;

    event Confirmed(address indexed who);
    event Deposited(address indexed asset, address indexed from, uint256 amount);
    event WithdrawalRequested(address indexed asset, address indexed to, uint256 amount, uint256 unlockAt);
    event RequestCancelled(address indexed asset, uint256 amount);
    event WithdrawalCompleted(address indexed asset, address indexed to, uint256 amount);
    event CancelledToRecovery(address indexed recovery);
    event Recovered(address indexed asset, uint256 amount);

    error BadRoles();
    error NotOwner();
    error NotGuardian();
    error NotAwaited();
    error NotReady();
    error SafeClosed();
    error StillOpen();
    error OverCap();
    error BadAsset();
    error BadAmount();
    error BadDestination();
    error AlreadyRequested();
    error NothingRequested();
    error TooEarly(uint256 unlockAt);
    error Expired();
    error TransferFailed();
    error Reentered();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier guarded() {
        if (lock != 1) revert Reentered();
        lock = 2;
        _;
        lock = 1;
    }

    /// @dev Three different addresses: one stolen key must never hold two of the roles.
    constructor(address owner_, address guardian_, address recovery_, address usdg_) {
        if (owner_ == address(0) || guardian_ == address(0) || recovery_ == address(0)) revert BadRoles();
        if (owner_ == guardian_ || owner_ == recovery_ || guardian_ == recovery_) revert BadRoles();
        if (recovery_ == usdg_ || recovery_ == address(this) || usdg_.code.length == 0) revert BadRoles();
        owner = owner_;
        guardian = guardian_;
        recovery = recovery_;
        usdg = usdg_;
    }

    // ------------------------------------------------------------------ setup

    /// @notice The guardian and the recovery address each send this once. A Safe takes no deposit before both did, so a mistyped
    ///         address or a lost key shows up while the Safe is still empty.
    function confirm() external {
        if (msg.sender == guardian && !guardianConfirmed) guardianConfirmed = true;
        else if (msg.sender == recovery && !recoveryConfirmed) recoveryConfirmed = true;
        else revert NotAwaited();
        emit Confirmed(msg.sender);
    }

    function ready() public view returns (bool) {
        return guardianConfirmed && recoveryConfirmed && !closed;
    }

    // --------------------------------------------------------------- deposits

    /// @notice Anyone may deposit ETH, up to the cap.
    receive() external payable {
        _open();
        if (address(this).balance > MAX_ETH) revert OverCap();
        emit Deposited(ETH, msg.sender, msg.value);
    }

    /// @notice Anyone may deposit USDG they approved, up to the cap.
    function depositUSDG(uint256 amount) external guarded {
        _open();
        if (amount == 0) revert BadAmount();
        uint256 before = _balance(usdg);
        if (before + amount > MAX_USDG) revert OverCap();
        if (!ISafeToken(usdg).transferFrom(msg.sender, address(this), amount)) revert TransferFailed();
        if (_balance(usdg) != before + amount) revert TransferFailed();
        emit Deposited(usdg, msg.sender, amount);
    }

    // ------------------------------------------------------------ withdrawals

    /// @notice Asks to withdraw. Destination and amount are fixed from here on. One open request per asset.
    function requestWithdrawal(address asset, address to, uint256 amount) external onlyOwner {
        if (closed) revert SafeClosed();
        _known(asset);
        if (to == address(0) || to == address(this) || to == usdg) revert BadDestination();
        if (amount == 0 || amount > _balance(asset)) revert BadAmount();
        Request storage r = requests[asset];
        if (r.requestedAt != 0 && block.timestamp < r.requestedAt + DELAY + WINDOW) revert AlreadyRequested();
        requests[asset] = Request(to, uint64(block.timestamp), amount);
        emit WithdrawalRequested(asset, to, amount, block.timestamp + DELAY);
    }

    /// @notice The owner takes a request back. The money stays in the Safe.
    function cancelRequest(address asset) external onlyOwner {
        Request memory r = requests[asset];
        if (r.requestedAt == 0) revert NothingRequested();
        delete requests[asset];
        emit RequestCancelled(asset, r.amount);
    }

    /// @notice Pays out a request from 24 hours after it was made, for 7 days.
    function completeWithdrawal(address asset) external onlyOwner guarded {
        Request memory r = requests[asset];
        if (r.requestedAt == 0) revert NothingRequested();
        uint256 unlockAt = r.requestedAt + DELAY;
        if (block.timestamp < unlockAt) revert TooEarly(unlockAt);
        if (block.timestamp >= unlockAt + WINDOW) revert Expired();
        delete requests[asset];
        if (!_send(asset, r.to, r.amount, gasleft())) revert TransferFailed();
        emit WithdrawalCompleted(asset, r.to, r.amount);
    }

    // --------------------------------------------------------------- guardian

    /// @notice The guardian's only power: cancel every request, close the Safe for good and send all of it to the recovery address.
    ///         Possible at any time, so it also helps when the owner's key is lost.
    /// @dev A transfer that fails (USDG paused by its issuer, for example) does not stop the other one or the closing. What is left
    ///      goes out later through `recover`.
    function cancelToRecovery() external guarded {
        if (msg.sender != guardian) revert NotGuardian();
        if (closed) revert SafeClosed();
        if (!guardianConfirmed || !recoveryConfirmed) revert NotReady();
        closed = true;
        delete requests[ETH];
        delete requests[usdg];
        emit CancelledToRecovery(recovery);
        _recover(ETH, 100_000);
        _recover(usdg, 300_000);
    }

    /// @notice After closing, anyone may push what is left, or arrives later, to the recovery address.
    function recover(address asset) external guarded {
        if (!closed) revert StillOpen();
        _known(asset);
        if (_balance(asset) == 0) revert BadAmount();
        if (!_recover(asset, gasleft())) revert TransferFailed();
    }

    // ------------------------------------------------------------------ views

    function requestOf(address asset) external view returns (address to, uint256 amount, uint256 requestedAt, uint256 unlockAt, uint256 expiresAt) {
        Request memory r = requests[asset];
        if (r.requestedAt == 0) return (address(0), 0, 0, 0, 0);
        return (r.to, r.amount, r.requestedAt, r.requestedAt + DELAY, r.requestedAt + DELAY + WINDOW);
    }

    // --------------------------------------------------------------- internal

    function _open() private view {
        if (closed) revert SafeClosed();
        if (!guardianConfirmed || !recoveryConfirmed) revert NotReady();
    }

    function _known(address asset) private view {
        if (asset != ETH && asset != usdg) revert BadAsset();
    }

    function _balance(address asset) private view returns (uint256) {
        return asset == ETH ? address(this).balance : ISafeToken(asset).balanceOf(address(this));
    }

    function _recover(address asset, uint256 gasCap) private returns (bool ok) {
        uint256 amount = _balance(asset);
        if (amount == 0) return true;
        ok = _send(asset, recovery, amount, gasCap);
        if (ok) emit Recovered(asset, amount);
    }

    /// @dev Never copies more than one word back, so a hostile receiver cannot burn gas with a huge answer.
    function _send(address asset, address to, uint256 amount, uint256 gasCap) private returns (bool ok) {
        if (asset == ETH) {
            assembly ("memory-safe") {
                ok := call(gasCap, to, amount, 0, 0, 0, 0)
            }
        } else {
            bytes memory data = abi.encodeCall(ISafeToken.transfer, (to, amount));
            assembly ("memory-safe") {
                ok := call(gasCap, asset, 0, add(data, 32), mload(data), 0, 32)
                // Separate statements: the answer may only be looked at after the call.
                ok := and(ok, and(gt(returndatasize(), 31), eq(mload(0), 1)))
            }
        }
    }
}
