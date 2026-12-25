// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

/// @dev Same behaviour as the canonical ERC-5564 announcer on Robinhood Chain (0x5564…4564).
contract MockAnnouncer {
    event Announcement(uint256 indexed schemeId, address indexed stealthAddress, address indexed caller, bytes ephemeralPubKey, bytes metadata);

    function announce(uint256 schemeId, address stealthAddress, bytes memory ephemeralPubKey, bytes memory metadata) external {
        emit Announcement(schemeId, stealthAddress, msg.sender, ephemeralPubKey, metadata);
    }
}

/// @dev Six-decimal token with the issuer powers the real USDG has (pause, wipe), a permit, and hostile modes.
contract MockUSDG {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    mapping(address => uint256) public nonces;
    bool public paused;
    uint256 public feeBps;
    uint8 public mode; // 0 normal, 1 returns false, 2 returns nothing, 3 returns 2, 4 calls back
    address public target;
    bytes public payload;
    bool public callbackOk;

    function mint(address to, uint256 v) external {
        balanceOf[to] += v;
    }

    function wipe(address a) external {
        balanceOf[a] = 0;
    }

    function setPaused(bool p) external {
        paused = p;
    }

    function setFee(uint256 bps) external {
        feeBps = bps;
    }

    function setMode(uint8 m, address t, bytes calldata p) external {
        mode = m;
        target = t;
        payload = p;
    }

    function approve(address s, uint256 v) external returns (bool) {
        allowance[msg.sender][s] = v;
        return true;
    }

    function DOMAIN_SEPARATOR() public view returns (bytes32) {
        return keccak256(abi.encode(keccak256("EIP712Domain(uint256 chainId,address verifyingContract)"), block.chainid, address(this)));
    }

    function permit(address o, address s, uint256 v, uint256 deadline, uint8 pv, bytes32 r, bytes32 ps) external {
        require(block.timestamp <= deadline, "late");
        bytes32 h = keccak256(
            abi.encode(keccak256("Permit(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline)"), o, s, v, nonces[o]++, deadline)
        );
        address who = ecrecover(keccak256(abi.encodePacked("\x19\x01", DOMAIN_SEPARATOR(), h)), pv, r, ps);
        require(who != address(0) && who == o, "sig");
        allowance[o][s] = v;
    }

    function transfer(address to, uint256 v) external returns (bool) {
        _move(msg.sender, to, v);
        return _answer();
    }

    function transferFrom(address from, address to, uint256 v) external returns (bool) {
        require(allowance[from][msg.sender] >= v, "allowance");
        allowance[from][msg.sender] -= v;
        _move(from, to, v);
        return _answer();
    }

    function _move(address from, address to, uint256 v) private {
        require(!paused, "paused");
        if (mode == 1) return;
        require(balanceOf[from] >= v, "balance");
        balanceOf[from] -= v;
        balanceOf[to] += v - (v * feeBps) / 10_000;
        if (mode == 4) (callbackOk,) = target.call(payload);
    }

    function _answer() private view returns (bool) {
        if (mode == 1) return false;
        if (mode == 2) {
            assembly {
                return(0, 0)
            }
        }
        if (mode == 3) {
            assembly {
                mstore(0, 2)
                return(0, 32)
            }
        }
        return true;
    }
}

/// @dev Receiver that refuses ETH until told otherwise.
contract Refuser {
    bool public open;

    function set(bool o) external {
        open = o;
    }

    function run(address to, bytes calldata data) external returns (bytes memory) {
        (bool ok, bytes memory out) = to.call(data);
        require(ok, "run");
        return out;
    }

    receive() external payable {
        require(open, "closed");
    }
}

/// @dev Owner contract that tries to enter the Safe again while it is being paid.
contract Reenterer {
    address public safe;
    bytes public again;
    bool public entered;

    function arm(address safe_, bytes calldata again_) external {
        safe = safe_;
        again = again_;
    }

    function run(address to, bytes calldata data) external returns (bytes memory) {
        (bool ok, bytes memory out) = to.call(data);
        require(ok, "run");
        return out;
    }

    receive() external payable {
        if (again.length > 0) (entered,) = safe.call(again);
    }
}

/// @dev Burns every bit of gas it is given.
contract GasBurner {
    function confirm(address safe) external {
        (bool ok,) = safe.call(abi.encodeWithSignature("confirm()"));
        require(ok);
    }

    receive() external payable {
        while (true) {}
    }
}

/// @dev Puts ETH into an address that would refuse it.
contract Forcer {
    constructor(address payable to) payable {
        selfdestruct(to);
    }
}
