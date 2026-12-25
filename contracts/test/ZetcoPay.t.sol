// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {ZetcoPay} from "../src/ZetcoPay.sol";
import {MockAnnouncer, MockUSDG, Refuser} from "./mocks/Mocks.sol";

contract ZetcoPayTest is Test {
    event Announcement(uint256 indexed schemeId, address indexed stealthAddress, address indexed caller, bytes ephemeralPubKey, bytes metadata);

    MockAnnouncer announcer;
    MockUSDG usdg;
    ZetcoPay pay;
    address payer;
    uint256 payerKey;
    address stealth = makeAddr("one-time");
    bytes key = hex"02aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    bytes1 constant TAG = 0x7f;

    function setUp() public {
        (payer, payerKey) = makeAddrAndKey("payer");
        announcer = new MockAnnouncer();
        usdg = new MockUSDG();
        pay = new ZetcoPay(address(announcer), address(usdg));
        vm.deal(payer, 10 ether);
        usdg.mint(payer, 1_000e6);
        vm.prank(payer);
        usdg.approve(address(pay), type(uint256).max);
    }

    function test_eth_lands_with_the_erc5564_note() public {
        bytes memory note = abi.encodePacked(TAG, hex"eeeeeeee", hex"EeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE", uint256(1 ether));
        assertEq(note.length, 57);
        vm.expectEmit(true, true, true, true, address(announcer));
        emit Announcement(1, stealth, address(pay), key, note);
        vm.prank(payer);
        pay.payETH{value: 1 ether}(stealth, key, TAG);
        assertEq(stealth.balance, 1 ether);
        assertEq(address(pay).balance, 0);
    }

    function test_usdg_lands_with_gas_money() public {
        bytes memory note = abi.encodePacked(
            TAG, hex"a9059cbb", address(usdg), uint256(25e6), hex"eeeeeeee", hex"EeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE", uint256(1e13)
        );
        vm.expectEmit(true, true, true, true, address(announcer));
        emit Announcement(1, stealth, address(pay), key, note);
        vm.prank(payer);
        pay.payUSDG{value: 1e13}(stealth, 25e6, key, TAG);
        assertEq(usdg.balanceOf(stealth), 25e6);
        assertEq(stealth.balance, 1e13);
        assertEq(usdg.balanceOf(address(pay)), 0);
    }

    function test_usdg_without_gas_money_has_the_plain_note() public {
        vm.expectEmit(true, true, true, true, address(announcer));
        emit Announcement(1, stealth, address(pay), key, abi.encodePacked(TAG, hex"a9059cbb", address(usdg), uint256(1)));
        vm.prank(payer);
        pay.payUSDG(stealth, 1, key, TAG);
    }

    function _permit(uint256 v) internal view returns (uint8 pv, bytes32 r, bytes32 s) {
        bytes32 h = keccak256(
            abi.encode(
                keccak256("Permit(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline)"),
                payer,
                address(pay),
                v,
                usdg.nonces(payer),
                block.timestamp + 600
            )
        );
        return vm.sign(payerKey, keccak256(abi.encodePacked("\x19\x01", usdg.DOMAIN_SEPARATOR(), h)));
    }

    function test_permit_pays_in_one_transaction_even_if_used_by_somebody_else() public {
        vm.prank(payer);
        usdg.approve(address(pay), 0);
        (uint8 v, bytes32 r, bytes32 s) = _permit(25e6);
        usdg.permit(payer, address(pay), 25e6, block.timestamp + 600, v, r, s); // a stranger was faster
        vm.prank(payer);
        pay.payUSDGWithPermit(stealth, 25e6, key, TAG, block.timestamp + 600, v, r, s);
        assertEq(usdg.balanceOf(stealth), 25e6);
        assertEq(usdg.allowance(payer, address(pay)), 0);
        vm.prank(payer);
        vm.expectRevert("allowance");
        pay.payUSDGWithPermit(stealth, 25e6, key, TAG, block.timestamp + 600, v, r, s);
    }

    function test_a_stranger_cannot_spend_an_allowance() public {
        vm.expectRevert("allowance");
        pay.payUSDG(makeAddr("thief"), 1e6, key, TAG);
        assertEq(usdg.balanceOf(payer), 1_000e6);
    }

    function test_bad_input_is_refused() public {
        vm.startPrank(payer);
        vm.expectRevert(ZetcoPay.ZeroAmount.selector);
        pay.payETH(stealth, key, TAG);
        vm.expectRevert(ZetcoPay.ZeroAmount.selector);
        pay.payUSDG(stealth, 0, key, TAG);
        vm.expectRevert(ZetcoPay.BadStealthAddress.selector);
        pay.payETH{value: 1}(address(0), key, TAG);
        vm.expectRevert(ZetcoPay.BadStealthAddress.selector);
        pay.payETH{value: 1}(address(usdg), key, TAG);
        bytes memory wrong = bytes.concat(key);
        wrong[0] = 0x04;
        vm.expectRevert(ZetcoPay.BadEphemeralKey.selector);
        pay.payETH{value: 1}(stealth, wrong, TAG);
        vm.expectRevert(ZetcoPay.BadEphemeralKey.selector);
        pay.payETH{value: 1}(stealth, hex"02", TAG);
        (bool ok,) = address(pay).call{value: 1}("");
        assertFalse(ok);
        vm.stopPrank();
        vm.expectRevert(ZetcoPay.NotAContract.selector);
        new ZetcoPay(address(1), address(usdg));
    }

    function test_a_token_that_lies_is_refused() public {
        vm.startPrank(payer);
        for (uint8 m = 1; m < 4; ++m) {
            usdg.setMode(m, address(0), "");
            vm.expectRevert();
            pay.payUSDG(stealth, 5e6, key, TAG);
        }
        usdg.setMode(0, address(0), "");
        usdg.setFee(1);
        vm.expectRevert(ZetcoPay.TransferFailed.selector);
        pay.payUSDG(stealth, 5e6, key, TAG);
    }

    function testFuzz_announced_amount_is_what_landed(uint96 eth, uint64 dollars, uint64 gasMoney) public {
        eth = uint96(bound(eth, 1, 5 ether));
        dollars = uint64(bound(dollars, 1, 1_000e6));
        address other = makeAddr("second");
        vm.recordLogs();
        vm.startPrank(payer);
        pay.payETH{value: eth}(stealth, key, TAG);
        pay.payUSDG{value: gasMoney % 1 ether}(other, dollars, key, TAG);
        assertEq(stealth.balance, eth);
        assertEq(usdg.balanceOf(other), dollars);
        assertEq(other.balance, gasMoney % 1 ether);
        assertEq(address(pay).balance + usdg.balanceOf(address(pay)), 0);
    }
}
