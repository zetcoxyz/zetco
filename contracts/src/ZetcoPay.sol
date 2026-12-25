// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

/// @notice ERC-5564 announcer, the shared contract every stealth payment on the chain can be announced through.
interface IStealthAnnouncer {
    function announce(uint256 schemeId, address stealthAddress, bytes memory ephemeralPubKey, bytes memory metadata) external;
}

interface IPaymentToken {
    function balanceOf(address account) external view returns (uint256);
    function transferFrom(address from, address to, uint256 value) external returns (bool);
    function permit(address owner, address spender, uint256 value, uint256 deadline, uint8 v, bytes32 r, bytes32 s) external;
}

/// @title ZetcoPay
/// @notice Pays ETH or USDG to a one-time address and announces it (ERC-5564, scheme 1) in the same transaction, so a payment
///         can never land without the note its recipient needs to find it. Keeps no balance, has no owner, takes no fee.
/// @dev The amounts in the announcement are written here from what really moved. An announcement whose caller is this contract
///      can therefore be trusted for its amounts; one from any other caller cannot.
contract ZetcoPay {
    /// @notice ERC-5564 scheme 1: secp256k1 with view tags.
    uint256 public constant SCHEME_ID = 1;
    /// @dev ERC-5564 metadata markers for the chain's own coin.
    bytes4 private constant NATIVE_SELECTOR = 0xeeeeeeee;
    address private constant NATIVE = 0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE;
    bytes4 private constant TRANSFER_SELECTOR = 0xa9059cbb;

    IStealthAnnouncer public immutable announcer;
    IPaymentToken public immutable usdg;

    error ZeroAmount();
    error BadStealthAddress();
    error BadEphemeralKey();
    error NotAContract();
    error TransferFailed();

    constructor(address announcer_, address usdg_) {
        if (announcer_.code.length == 0 || usdg_.code.length == 0) revert NotAContract();
        announcer = IStealthAnnouncer(announcer_);
        usdg = IPaymentToken(usdg_);
    }

    /// @notice Sends the whole value to `stealth` and announces it.
    function payETH(address stealth, bytes calldata ephemeralPubKey, bytes1 viewTag) external payable {
        if (msg.value == 0) revert ZeroAmount();
        _check(stealth, ephemeralPubKey);
        _forward(stealth);
        announcer.announce(SCHEME_ID, stealth, ephemeralPubKey, _ethNote(viewTag, msg.value));
    }

    /// @notice Moves `amount` USDG from the caller to `stealth` and announces it. Any ETH sent along goes to `stealth` too, so the
    ///         recipient can pay the network fee of moving the USDG on.
    function payUSDG(address stealth, uint256 amount, bytes calldata ephemeralPubKey, bytes1 viewTag) external payable {
        _payUSDG(stealth, amount, ephemeralPubKey, viewTag);
    }

    /// @notice The same with an EIP-2612 permit instead of an approval sent beforehand.
    /// @dev Somebody else may have used the permit already. That sets the same allowance, so its failure alone is not an error.
    function payUSDGWithPermit(
        address stealth,
        uint256 amount,
        bytes calldata ephemeralPubKey,
        bytes1 viewTag,
        uint256 deadline,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external payable {
        try usdg.permit(msg.sender, address(this), amount, deadline, v, r, s) {} catch {}
        _payUSDG(stealth, amount, ephemeralPubKey, viewTag);
    }

    function _payUSDG(address stealth, uint256 amount, bytes calldata ephemeralPubKey, bytes1 viewTag) private {
        if (amount == 0) revert ZeroAmount();
        _check(stealth, ephemeralPubKey);
        uint256 before = usdg.balanceOf(stealth);
        if (!usdg.transferFrom(msg.sender, stealth, amount)) revert TransferFailed();
        if (usdg.balanceOf(stealth) != before + amount) revert TransferFailed();
        bytes memory note = abi.encodePacked(viewTag, TRANSFER_SELECTOR, address(usdg), amount);
        if (msg.value > 0) {
            _forward(stealth);
            // The ETH is a second transfer in the same announcement, in the same 56-byte layout.
            note = bytes.concat(note, NATIVE_SELECTOR, bytes20(NATIVE), bytes32(msg.value));
        }
        announcer.announce(SCHEME_ID, stealth, ephemeralPubKey, note);
    }

    function _ethNote(bytes1 viewTag, uint256 amount) private pure returns (bytes memory) {
        return abi.encodePacked(viewTag, NATIVE_SELECTOR, NATIVE, amount);
    }

    /// @dev A one-time address is a fresh key. Code there means the caller computed something else.
    function _check(address stealth, bytes calldata key) private view {
        if (stealth == address(0) || stealth.code.length != 0) revert BadStealthAddress();
        if (key.length != 33 || (key[0] != 0x02 && key[0] != 0x03)) revert BadEphemeralKey();
    }

    function _forward(address stealth) private {
        (bool ok,) = stealth.call{value: msg.value}("");
        if (!ok) revert TransferFailed();
    }
}
