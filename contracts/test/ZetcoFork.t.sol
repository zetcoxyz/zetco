// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {ZetcoPay} from "../src/ZetcoPay.sol";
import {ZetcoSafe} from "../src/ZetcoSafe.sol";
import {ZetcoSafeFactory} from "../src/ZetcoSafeFactory.sol";

interface IRealUSDG {
    function balanceOf(address a) external view returns (uint256);
    function transfer(address to, uint256 v) external returns (bool);
    function approve(address s, uint256 v) external returns (bool);
    function nonces(address a) external view returns (uint256);
    function DOMAIN_SEPARATOR() external view returns (bytes32);
    function permit(address o, address s, uint256 v, uint256 d, uint8 pv, bytes32 r, bytes32 ps) external;
    function transferWithAuthorization(address f, address t, uint256 v, uint256 a, uint256 b, bytes32 n, uint8 pv, bytes32 r, bytes32 s) external;
    function receiveWithAuthorization(address f, address t, uint256 v, uint256 a, uint256 b, bytes32 n, uint8 pv, bytes32 r, bytes32 s) external;
    function defaultAdmin() external view returns (address);
    function grantRole(bytes32 role, address account) external;
    function pause() external;
    function unpause() external;
}

/// @dev Robinhood Chain state with the real USDG and the real ERC-5564 announcer. Run with FORK=1 and --fork-url.
contract ZetcoForkTest is Test {
    IRealUSDG constant USDG = IRealUSDG(0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168);
    address constant ANNOUNCER = 0x55649E01B5Df198D18D95b5cc5051630cfD45564;
    address constant HOLDER = 0x9D53d5E3bd5E8d4Cbfa6DB1ca238AEA02E651010; // a lending market holding USDG
    bytes32 constant PAUSE_ROLE = 0x139c2898040ef16910dc9f44dc697df79363da767d8bc92f2e310312b816e46d;
    bytes32 constant RECEIVE_TYPEHASH =
        keccak256("ReceiveWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)");
    ZetcoPay pay;
    ZetcoSafeFactory factory;
    address payer;
    uint256 payerKey;
    address stealth;
    uint256 stealthKey;
    bytes key = hex"02aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

    modifier onFork() {
        vm.skip(!vm.envOr("FORK", false));
        _;
    }

    function setUp() public {
        if (!vm.envOr("FORK", false)) return;
        assertEq(block.chainid, 4663);
        (payer, payerKey) = makeAddrAndKey("zetco payer");
        (stealth, stealthKey) = makeAddrAndKey("zetco one-time");
        pay = new ZetcoPay(ANNOUNCER, address(USDG));
        factory = new ZetcoSafeFactory(address(USDG));
        vm.deal(payer, 1 ether);
        vm.prank(HOLDER);
        USDG.transfer(payer, 100e6);
    }

    function test_fork_domain_is_name_and_version_1() public onFork {
        assertEq(
            USDG.DOMAIN_SEPARATOR(),
            keccak256(
                abi.encode(
                    keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                    keccak256("Global Dollar"),
                    keccak256("1"),
                    block.chainid,
                    address(USDG)
                )
            )
        );
    }

    /// One transaction to pay in USDG, thanks to the permit of the real token.
    function test_fork_permit_payment_with_real_announcer() public onFork {
        uint256 until = block.timestamp + 600;
        bytes32 h = keccak256(
            abi.encode(
                keccak256("Permit(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline)"),
                payer,
                address(pay),
                uint256(25e6),
                USDG.nonces(payer),
                until
            )
        );
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(payerKey, keccak256(abi.encodePacked("\x19\x01", USDG.DOMAIN_SEPARATOR(), h)));
        vm.prank(payer);
        pay.payUSDGWithPermit{value: 1e13}(stealth, 25e6, key, 0x7f, until, v, r, s);
        assertEq(USDG.balanceOf(stealth), 25e6);
        assertEq(stealth.balance, 1e13);
        // Way 1 out: the one-time address pays its own fee.
        vm.prank(stealth);
        USDG.transfer(payer, 25e6);
        assertEq(USDG.balanceOf(stealth), 0);
    }

    /// Way 2 out: the one-time address holds no ETH at all. It signs, the receiving wallet sends.
    function test_fork_usdg_leaves_an_address_without_eth() public onFork {
        vm.startPrank(payer);
        USDG.approve(address(pay), 25e6);
        pay.payUSDG(stealth, 25e6, key, 0x7f);
        vm.stopPrank();
        assertEq(stealth.balance, 0);
        address home = makeAddr("zetco home");
        bytes32 nonce = keccak256("n");
        uint256 until = block.timestamp + 600;
        bytes32 h = keccak256(abi.encode(RECEIVE_TYPEHASH, stealth, home, uint256(25e6), uint256(0), until, nonce));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(stealthKey, keccak256(abi.encodePacked("\x19\x01", USDG.DOMAIN_SEPARATOR(), h)));
        vm.prank(makeAddr("somebody else"));
        vm.expectRevert(); // only the receiver may use it
        USDG.receiveWithAuthorization(stealth, home, 25e6, 0, until, nonce, v, r, s);
        vm.prank(home);
        USDG.receiveWithAuthorization(stealth, home, 25e6, 0, until, nonce, v, r, s);
        assertEq(USDG.balanceOf(home), 25e6);
        // The real token answers a second use with silence instead of a revert, so the site must look for the Transfer event.
        vm.prank(payer);
        USDG.transfer(stealth, 25e6);
        vm.prank(home);
        USDG.receiveWithAuthorization(stealth, home, 25e6, 0, until, nonce, v, r, s);
        assertEq(USDG.balanceOf(home), 25e6);
        assertEq(USDG.balanceOf(stealth), 25e6);
    }

    function test_fork_safe_with_real_usdg_and_a_pause() public onFork {
        address guardian = makeAddr("zetco guardian");
        address recovery = makeAddr("zetco recovery");
        vm.prank(payer);
        ZetcoSafe safe = ZetcoSafe(payable(factory.createSafe(guardian, recovery)));
        vm.prank(guardian);
        safe.confirm();
        vm.prank(recovery);
        safe.confirm();
        vm.startPrank(payer);
        USDG.approve(address(safe), 50e6);
        safe.depositUSDG(50e6);
        (bool ok,) = address(safe).call{value: 0.1 ether}("");
        assertTrue(ok);
        safe.requestWithdrawal(address(USDG), payer, 20e6);
        vm.expectRevert(abi.encodeWithSelector(ZetcoSafe.TooEarly.selector, block.timestamp + 24 hours));
        safe.completeWithdrawal(address(USDG));
        vm.warp(block.timestamp + 24 hours);
        safe.completeWithdrawal(address(USDG));
        vm.stopPrank();
        assertEq(USDG.balanceOf(address(safe)), 30e6);
        // The issuer pauses USDG: closing still works, ETH leaves, USDG waits.
        address admin = USDG.defaultAdmin();
        vm.startPrank(admin);
        USDG.grantRole(PAUSE_ROLE, admin);
        USDG.pause();
        vm.stopPrank();
        vm.prank(guardian);
        safe.cancelToRecovery();
        assertEq(recovery.balance, 0.1 ether);
        assertEq(USDG.balanceOf(address(safe)), 30e6);
        vm.prank(admin);
        USDG.unpause();
        safe.recover(address(USDG));
        assertEq(USDG.balanceOf(recovery), 30e6);
    }
}
