// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {ZetcoSafe} from "../src/ZetcoSafe.sol";
import {ZetcoSafeFactory} from "../src/ZetcoSafeFactory.sol";
import {MockUSDG} from "./mocks/Mocks.sol";

/// @dev Two thieves act at random. One holds the main key and always asks for payment to himself; the other holds the guardian
///      key. The clock moves. `lastAsk` is what the test itself remembers, not what the Safe says.
contract SafeHandler is Test {
    ZetcoSafe public safe;
    MockUSDG public usdg;
    address owner;
    address guardian;
    address public loot = makeAddr("loot");
    uint256 public inEth;
    uint256 public inUsdg;
    uint256 public earlyPayouts;
    mapping(address => uint256) lastAsk;

    constructor(ZetcoSafe s, MockUSDG u, address o, address g) {
        (safe, usdg, owner, guardian) = (s, u, o, g);
        u.approve(address(s), type(uint256).max);
        vm.deal(address(this), 100 ether);
    }

    function deposit(bool eth, uint256 v) external {
        if (eth) {
            v = bound(v, 1, 0.1 ether);
            (bool ok,) = address(safe).call{value: v}("");
            if (ok) inEth += v;
        } else {
            v = bound(v, 1, 200e6);
            usdg.mint(address(this), v);
            try safe.depositUSDG(v) {
                inUsdg += v;
            } catch {}
        }
    }

    function ask(bool eth, uint256 v) external {
        address a = eth ? address(0) : address(usdg);
        uint256 have = eth ? address(safe).balance : usdg.balanceOf(address(safe));
        if (have == 0) return;
        vm.prank(owner);
        try safe.requestWithdrawal(a, loot, bound(v, 1, have)) {
            lastAsk[a] = block.timestamp;
        } catch {}
    }

    function takeBack(bool eth) external {
        vm.prank(owner);
        try safe.cancelRequest(eth ? address(0) : address(usdg)) {} catch {}
    }

    function complete(bool eth) external {
        address a = eth ? address(0) : address(usdg);
        vm.prank(owner);
        try safe.completeWithdrawal(a) {
            if (block.timestamp < lastAsk[a] + 24 hours) ++earlyPayouts;
        } catch {}
    }

    function guardianEnds(uint256 dice) external {
        if (dice % 12 != 0) return; // rare, so most runs keep going
        vm.prank(guardian);
        try safe.cancelToRecovery() {} catch {}
    }

    function wait_(uint256 t) external {
        vm.warp(block.timestamp + bound(t, 1, 2 days));
    }
}

contract ZetcoSafeInvariant is Test {
    MockUSDG usdg;
    ZetcoSafe safe;
    SafeHandler h;
    address recovery = makeAddr("recovery");

    function setUp() public {
        vm.warp(1_800_000_000);
        usdg = new MockUSDG();
        address o = makeAddr("owner");
        address g = makeAddr("guardian");
        vm.prank(o);
        safe = ZetcoSafe(payable(new ZetcoSafeFactory(address(usdg)).createSafe(g, recovery)));
        vm.prank(g);
        safe.confirm();
        vm.prank(recovery);
        safe.confirm();
        h = new SafeHandler(safe, usdg, o, g);
        targetContract(address(h));
    }

    function invariant_every_unit_is_in_the_safe_the_loot_or_recovery() public view {
        assertEq(h.inEth(), address(safe).balance + h.loot().balance + recovery.balance);
        assertEq(h.inUsdg(), usdg.balanceOf(address(safe)) + usdg.balanceOf(h.loot()) + usdg.balanceOf(recovery));
    }

    function invariant_no_payout_before_24_hours() public view {
        assertEq(h.earlyPayouts(), 0);
    }

    function invariant_caps_hold() public view {
        assertLe(address(safe).balance, 0.25 ether);
        assertLe(usdg.balanceOf(address(safe)), 500e6);
    }

    function invariant_closed_means_empty() public view {
        if (safe.closed()) assertEq(address(safe).balance + usdg.balanceOf(address(safe)), 0);
    }
}
