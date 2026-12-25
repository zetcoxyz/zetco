// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {ZetcoSafe} from "../src/ZetcoSafe.sol";
import {ZetcoSafeFactory} from "../src/ZetcoSafeFactory.sol";
import {MockUSDG, Refuser, Reenterer, GasBurner, Forcer} from "./mocks/Mocks.sol";

contract ZetcoSafeTest is Test {
    MockUSDG usdg;
    ZetcoSafeFactory factory;
    ZetcoSafe safe;
    address owner = makeAddr("owner");
    address guardian = makeAddr("guardian");
    address recovery = makeAddr("recovery");
    address shop = makeAddr("shop");
    address thief = makeAddr("thief place");
    address constant ETH = address(0);
    uint256 constant T0 = 1_800_000_000;

    function setUp() public {
        vm.warp(T0);
        usdg = new MockUSDG();
        factory = new ZetcoSafeFactory(address(usdg));
        safe = _ready(owner, guardian, recovery);
        vm.deal(owner, 10 ether);
        usdg.mint(owner, 10_000e6);
        vm.prank(owner);
        usdg.approve(address(safe), type(uint256).max);
    }

    function _create(address o, address g, address r) internal returns (ZetcoSafe s) {
        vm.prank(o);
        s = ZetcoSafe(payable(factory.createSafe(g, r)));
    }

    function _ready(address o, address g, address r) internal returns (ZetcoSafe s) {
        s = _create(o, g, r);
        vm.prank(g);
        s.confirm();
        vm.prank(r);
        s.confirm();
    }

    function _put(uint256 eth, uint256 dollars) internal {
        vm.startPrank(owner);
        if (eth > 0) {
            (bool ok,) = address(safe).call{value: eth}("");
            assertTrue(ok);
        }
        if (dollars > 0) safe.depositUSDG(dollars);
        vm.stopPrank();
    }

    function _ask(address asset, address to, uint256 amount) internal {
        vm.prank(owner);
        safe.requestWithdrawal(asset, to, amount);
    }

    // ---------------------------------------------------------------- roles

    function test_roles_must_be_three_different_addresses() public {
        vm.startPrank(owner);
        vm.expectRevert(ZetcoSafe.BadRoles.selector);
        factory.createSafe(owner, recovery);
        vm.expectRevert(ZetcoSafe.BadRoles.selector);
        factory.createSafe(guardian, owner);
        vm.expectRevert(ZetcoSafe.BadRoles.selector);
        factory.createSafe(guardian, guardian);
        vm.expectRevert(ZetcoSafe.BadRoles.selector);
        factory.createSafe(address(0), recovery);
        vm.expectRevert(ZetcoSafe.BadRoles.selector);
        factory.createSafe(guardian, address(0));
        vm.expectRevert(ZetcoSafe.BadRoles.selector);
        factory.createSafe(guardian, address(usdg));
        vm.stopPrank();
    }

    function test_no_deposit_before_both_confirmed() public {
        ZetcoSafe s = _create(owner, guardian, recovery);
        vm.startPrank(owner);
        usdg.approve(address(s), 1e6);
        (bool ok,) = address(s).call{value: 1}("");
        assertFalse(ok);
        vm.expectRevert(ZetcoSafe.NotReady.selector);
        s.depositUSDG(1e6);
        vm.stopPrank();
        vm.prank(guardian);
        s.confirm();
        vm.prank(owner);
        (ok,) = address(s).call{value: 1}("");
        assertFalse(ok);
        vm.prank(guardian);
        vm.expectRevert(ZetcoSafe.NotReady.selector); // an unproven recovery address must not receive anything
        s.cancelToRecovery();
        vm.prank(recovery);
        s.confirm();
        vm.prank(owner);
        (ok,) = address(s).call{value: 1}("");
        assertTrue(ok);
    }

    function test_confirm_only_once_and_only_the_two() public {
        address[4] memory who = [owner, guardian, recovery, thief];
        for (uint256 i; i < 4; ++i) {
            vm.prank(who[i]);
            vm.expectRevert(ZetcoSafe.NotAwaited.selector);
            safe.confirm();
        }
    }

    function test_money_sent_before_confirming_is_not_stuck() public {
        ZetcoSafe s = _create(owner, guardian, recovery);
        usdg.mint(address(s), 5e6);
        vm.prank(owner);
        s.requestWithdrawal(address(usdg), owner, 5e6);
        vm.warp(T0 + 24 hours);
        vm.prank(owner);
        s.completeWithdrawal(address(usdg));
        assertEq(usdg.balanceOf(address(s)), 0);
    }

    // ----------------------------------------------------------------- caps

    function test_caps_to_the_unit() public {
        _put(0.25 ether, 500e6);
        vm.prank(owner);
        (bool ok, bytes memory why) = address(safe).call{value: 1}("");
        assertFalse(ok);
        assertEq(bytes4(why), ZetcoSafe.OverCap.selector);
        vm.prank(owner);
        vm.expectRevert(ZetcoSafe.OverCap.selector);
        safe.depositUSDG(1);
    }

    function test_money_over_the_cap_can_still_leave() public {
        _put(0.25 ether, 500e6);
        new Forcer{value: 1 ether}(payable(address(safe)));
        usdg.mint(address(safe), 700e6);
        _ask(ETH, shop, 1.25 ether);
        _ask(address(usdg), shop, 1_200e6);
        vm.warp(T0 + 24 hours);
        vm.startPrank(owner);
        safe.completeWithdrawal(ETH);
        safe.completeWithdrawal(address(usdg));
        assertEq(shop.balance, 1.25 ether);
        assertEq(usdg.balanceOf(shop), 1_200e6);
    }

    // --------------------------------------------------- the 24 hours, exactly

    function test_refused_one_second_early_paid_on_the_second() public {
        _put(0.2 ether, 0);
        _ask(ETH, shop, 0.2 ether);
        vm.warp(T0 + 24 hours - 1);
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(ZetcoSafe.TooEarly.selector, T0 + 24 hours));
        safe.completeWithdrawal(ETH);
        vm.warp(T0 + 24 hours);
        vm.prank(owner);
        safe.completeWithdrawal(ETH);
        assertEq(shop.balance, 0.2 ether);
        vm.prank(owner);
        vm.expectRevert(ZetcoSafe.NothingRequested.selector);
        safe.completeWithdrawal(ETH);
    }

    function test_request_expires_and_cannot_skip_a_later_wait() public {
        _put(0.1 ether, 0);
        _ask(ETH, shop, 0.1 ether);
        vm.warp(T0 + 8 days - 1);
        uint256 snap = vm.snapshotState();
        vm.prank(owner);
        safe.completeWithdrawal(ETH);
        vm.revertToState(snap);
        vm.warp(T0 + 8 days);
        vm.prank(owner);
        vm.expectRevert(ZetcoSafe.Expired.selector);
        safe.completeWithdrawal(ETH);
        // A new request takes the place of the void one and waits again.
        _ask(ETH, shop, 0.1 ether);
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(ZetcoSafe.TooEarly.selector, T0 + 9 days));
        safe.completeWithdrawal(ETH);
    }

    function test_cannot_ask_for_more_than_there_is() public {
        _put(0.1 ether, 0);
        vm.startPrank(owner);
        vm.expectRevert(ZetcoSafe.BadAmount.selector);
        safe.requestWithdrawal(ETH, shop, 0.1 ether + 1);
        vm.expectRevert(ZetcoSafe.BadAmount.selector);
        safe.requestWithdrawal(ETH, shop, 0);
        vm.expectRevert(ZetcoSafe.BadAsset.selector);
        safe.requestWithdrawal(address(1), shop, 1);
        vm.expectRevert(ZetcoSafe.BadDestination.selector);
        safe.requestWithdrawal(ETH, address(0), 1);
        vm.expectRevert(ZetcoSafe.BadDestination.selector);
        safe.requestWithdrawal(ETH, address(safe), 1);
        vm.expectRevert(ZetcoSafe.BadDestination.selector);
        safe.requestWithdrawal(ETH, address(usdg), 1);
    }

    function test_open_request_cannot_be_replaced() public {
        _put(0.1 ether, 10e6);
        _ask(ETH, shop, 0.05 ether);
        vm.prank(owner);
        vm.expectRevert(ZetcoSafe.AlreadyRequested.selector);
        safe.requestWithdrawal(ETH, thief, 0.1 ether);
        _ask(address(usdg), shop, 10e6); // the other asset has its own place
    }

    function test_owner_takes_a_request_back() public {
        _put(0.1 ether, 0);
        _ask(ETH, shop, 0.1 ether);
        vm.prank(owner);
        safe.cancelRequest(ETH);
        assertEq(address(safe).balance, 0.1 ether);
        (,, uint256 at,,) = safe.requestOf(ETH);
        assertEq(at, 0);
        vm.prank(owner);
        vm.expectRevert(ZetcoSafe.NothingRequested.selector);
        safe.cancelRequest(ETH);
    }

    // -------------------------------------------- a thief with the main key

    function test_thief_with_main_key_waits_and_the_guardian_stops_him() public {
        _put(0.25 ether, 500e6);
        _ask(ETH, thief, 0.25 ether);
        _ask(address(usdg), thief, 500e6);
        vm.warp(T0 + 23 hours);
        vm.prank(guardian);
        safe.cancelToRecovery();
        assertEq(recovery.balance, 0.25 ether);
        assertEq(usdg.balanceOf(recovery), 500e6);
        vm.warp(T0 + 25 hours);
        vm.startPrank(owner);
        vm.expectRevert(ZetcoSafe.NothingRequested.selector);
        safe.completeWithdrawal(ETH);
        vm.expectRevert(ZetcoSafe.SafeClosed.selector);
        safe.requestWithdrawal(ETH, thief, 1);
        vm.expectRevert(ZetcoSafe.SafeClosed.selector);
        safe.depositUSDG(1e6);
        (bool ok,) = address(safe).call{value: 1}("");
        assertFalse(ok);
        vm.stopPrank();
        assertEq(thief.balance, 0);
        assertEq(usdg.balanceOf(thief), 0);
    }

    function test_guardian_can_still_act_after_24h_until_the_payout() public {
        _put(0.25 ether, 0);
        _ask(ETH, thief, 0.25 ether);
        vm.warp(T0 + 30 hours);
        vm.prank(guardian);
        safe.cancelToRecovery();
        assertEq(recovery.balance, 0.25 ether);
    }

    /// The honest limit: with nobody watching for 24 hours, the thief gets the money.
    function test_thief_with_main_key_wins_if_nobody_acts() public {
        _put(0.25 ether, 0);
        _ask(ETH, thief, 0.25 ether);
        vm.warp(T0 + 24 hours);
        vm.prank(owner);
        safe.completeWithdrawal(ETH);
        assertEq(thief.balance, 0.25 ether);
    }

    function test_thief_with_main_key_cannot_use_guardian_power() public {
        _put(0.1 ether, 0);
        vm.prank(owner);
        vm.expectRevert(ZetcoSafe.NotGuardian.selector);
        safe.cancelToRecovery();
        vm.prank(owner);
        vm.expectRevert(ZetcoSafe.StillOpen.selector);
        safe.recover(ETH);
    }

    /// Neither the guardian, the recovery address, the delay nor the caps can be changed: the contract has no function for it.
    function test_there_is_no_function_that_changes_a_role() public {
        string[12] memory tries = [
            "setGuardian(address)",
            "changeGuardian(address)",
            "setRecovery(address)",
            "changeRecovery(address)",
            "transferOwnership(address)",
            "setOwner(address)",
            "setDelay(uint256)",
            "setCap(uint256)",
            "upgradeTo(address)",
            "execute(address,uint256,bytes)",
            "renounceOwnership()",
            "reopen()"
        ];
        address[4] memory who = [owner, guardian, recovery, address(factory)];
        for (uint256 i; i < tries.length; ++i) {
            for (uint256 k; k < 4; ++k) {
                vm.prank(who[k]);
                (bool ok,) = address(safe).call(abi.encodeWithSelector(bytes4(keccak256(bytes(tries[i]))), thief, thief, ""));
                assertFalse(ok, tries[i]);
            }
        }
        assertEq(safe.owner(), owner);
        assertEq(safe.guardian(), guardian);
        assertEq(safe.recovery(), recovery);
    }

    // ----------------------------------------- a thief with the guardian key

    function test_thief_with_guardian_key_can_only_send_it_to_recovery() public {
        _put(0.25 ether, 500e6);
        vm.startPrank(guardian);
        vm.expectRevert(ZetcoSafe.NotOwner.selector);
        safe.requestWithdrawal(ETH, thief, 1);
        vm.expectRevert(ZetcoSafe.NotOwner.selector);
        safe.completeWithdrawal(ETH);
        vm.expectRevert(ZetcoSafe.NotOwner.selector);
        safe.cancelRequest(ETH);
        safe.cancelToRecovery();
        vm.stopPrank();
        assertEq(recovery.balance, 0.25 ether);
        assertEq(usdg.balanceOf(recovery), 500e6);
        assertEq(guardian.balance, 0);
        assertEq(usdg.balanceOf(guardian), 0);
        vm.prank(guardian);
        vm.expectRevert(ZetcoSafe.SafeClosed.selector);
        safe.cancelToRecovery();
    }

    function test_thief_with_recovery_key_can_do_nothing_alone() public {
        _put(0.25 ether, 500e6);
        vm.startPrank(recovery);
        vm.expectRevert(ZetcoSafe.NotOwner.selector);
        safe.requestWithdrawal(ETH, recovery, 1);
        vm.expectRevert(ZetcoSafe.NotOwner.selector);
        safe.completeWithdrawal(ETH);
        vm.expectRevert(ZetcoSafe.NotGuardian.selector);
        safe.cancelToRecovery();
        vm.expectRevert(ZetcoSafe.StillOpen.selector);
        safe.recover(ETH);
        vm.stopPrank();
    }

    function test_lost_main_key_guardian_saves_the_money() public {
        _put(0.25 ether, 500e6);
        vm.warp(T0 + 400 days);
        vm.prank(guardian);
        safe.cancelToRecovery();
        assertEq(recovery.balance, 0.25 ether);
        assertEq(usdg.balanceOf(recovery), 500e6);
    }

    function test_lost_guardian_key_owner_leaves_after_24h() public {
        _put(0.25 ether, 0);
        _ask(ETH, owner, 0.25 ether);
        vm.warp(T0 + 24 hours);
        uint256 had = owner.balance;
        vm.prank(owner);
        safe.completeWithdrawal(ETH);
        assertEq(owner.balance, had + 0.25 ether);
    }

    // ----------------------------------------------- a thief with several keys

    function test_thief_with_guardian_and_recovery_takes_all_at_once() public {
        _put(0.25 ether, 500e6);
        vm.prank(guardian);
        safe.cancelToRecovery();
        vm.startPrank(recovery);
        (bool ok,) = thief.call{value: 0.25 ether}("");
        assertTrue(ok);
        usdg.transfer(thief, 500e6);
        vm.stopPrank();
        assertEq(block.timestamp, T0);
        assertEq(thief.balance, 0.25 ether);
        assertEq(usdg.balanceOf(thief), 500e6);
    }

    function test_thief_with_owner_and_recovery_waits_unless_the_guardian_pays_him() public {
        _put(0.25 ether, 0);
        _ask(ETH, thief, 0.25 ether);
        vm.warp(T0 + 24 hours - 1);
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(ZetcoSafe.TooEarly.selector, T0 + 24 hours));
        safe.completeWithdrawal(ETH);
        vm.prank(recovery);
        vm.expectRevert(ZetcoSafe.StillOpen.selector);
        safe.recover(ETH);
        uint256 snap = vm.snapshotState();
        // The real owner has the same key: he can take the request back.
        vm.prank(owner);
        safe.cancelRequest(ETH);
        vm.warp(T0 + 2 days);
        vm.prank(owner);
        vm.expectRevert(ZetcoSafe.NothingRequested.selector);
        safe.completeWithdrawal(ETH);
        vm.revertToState(snap);
        // A guardian who cancels sends the money to the stolen recovery key.
        vm.prank(guardian);
        safe.cancelToRecovery();
        assertEq(recovery.balance, 0.25 ether);
    }

    function test_thief_with_all_three_keys_takes_all_at_once() public {
        _put(0.25 ether, 500e6);
        _ask(ETH, owner, 0.25 ether);
        vm.prank(guardian);
        safe.cancelToRecovery();
        vm.prank(owner);
        vm.expectRevert(ZetcoSafe.NothingRequested.selector);
        safe.completeWithdrawal(ETH);
        assertEq(recovery.balance, 0.25 ether);
        assertEq(usdg.balanceOf(recovery), 500e6);
    }

    // --------------------------------------------- hostile tokens, receivers

    function test_paused_usdg_does_not_block_eth_recovery() public {
        _put(0.25 ether, 500e6);
        usdg.setPaused(true);
        vm.prank(guardian);
        safe.cancelToRecovery();
        assertEq(recovery.balance, 0.25 ether);
        assertEq(usdg.balanceOf(address(safe)), 500e6);
        vm.expectRevert(ZetcoSafe.TransferFailed.selector);
        safe.recover(address(usdg));
        usdg.setPaused(false);
        vm.prank(shop); // anyone may push it, only to the recovery address
        safe.recover(address(usdg));
        assertEq(usdg.balanceOf(recovery), 500e6);
        vm.expectRevert(ZetcoSafe.BadAmount.selector);
        safe.recover(address(usdg));
        vm.expectRevert(ZetcoSafe.BadAsset.selector);
        safe.recover(thief);
    }

    function test_usdg_arriving_after_closing_goes_to_recovery() public {
        vm.prank(guardian);
        safe.cancelToRecovery();
        usdg.mint(address(safe), 9e6);
        safe.recover(address(usdg));
        assertEq(usdg.balanceOf(recovery), 9e6);
    }

    function test_recovery_contract_that_burns_gas_cannot_block_closing() public {
        GasBurner burner = new GasBurner();
        ZetcoSafe s = _create(owner, guardian, address(burner));
        vm.prank(guardian);
        s.confirm();
        burner.confirm(address(s));
        vm.prank(owner);
        (bool ok,) = address(s).call{value: 0.1 ether}("");
        assertTrue(ok);
        usdg.mint(address(s), 5e6);
        vm.prank(guardian);
        s.cancelToRecovery{gas: 600_000}();
        assertTrue(s.closed());
        assertEq(usdg.balanceOf(address(burner)), 5e6);
    }

    function test_recovery_contract_that_refuses_eth_can_be_retried() public {
        Refuser r = new Refuser();
        ZetcoSafe s = _create(owner, guardian, address(r));
        vm.prank(guardian);
        s.confirm();
        r.run(address(s), abi.encodeCall(ZetcoSafe.confirm, ()));
        vm.prank(owner);
        (bool ok,) = address(s).call{value: 0.1 ether}("");
        assertTrue(ok);
        vm.prank(guardian);
        s.cancelToRecovery();
        assertEq(address(s).balance, 0.1 ether);
        vm.expectRevert(ZetcoSafe.TransferFailed.selector);
        s.recover(ETH);
        r.set(true);
        s.recover(ETH);
        assertEq(address(r).balance, 0.1 ether);
    }

    function test_refused_payout_keeps_the_request() public {
        Refuser r = new Refuser();
        _put(0.1 ether, 0);
        _ask(ETH, address(r), 0.1 ether);
        vm.warp(T0 + 24 hours);
        vm.prank(owner);
        vm.expectRevert(ZetcoSafe.TransferFailed.selector);
        safe.completeWithdrawal(ETH);
        (address to,,,,) = safe.requestOf(ETH);
        assertEq(to, address(r));
    }

    function test_reentering_owner_is_refused() public {
        Reenterer me = new Reenterer();
        vm.prank(address(me));
        ZetcoSafe s = ZetcoSafe(payable(factory.createSafe(guardian, recovery)));
        vm.prank(guardian);
        s.confirm();
        vm.prank(recovery);
        s.confirm();
        vm.deal(address(this), 1 ether);
        (bool ok,) = address(s).call{value: 0.2 ether}("");
        assertTrue(ok);
        me.run(address(s), abi.encodeCall(ZetcoSafe.requestWithdrawal, (ETH, address(me), 0.1 ether)));
        vm.warp(T0 + 24 hours);
        me.arm(address(s), abi.encodeCall(ZetcoSafe.completeWithdrawal, (ETH)));
        me.run(address(s), abi.encodeCall(ZetcoSafe.completeWithdrawal, (ETH)));
        assertFalse(me.entered());
        assertEq(address(me).balance, 0.1 ether);
        assertEq(address(s).balance, 0.1 ether);
    }

    function test_reentering_token_is_refused() public {
        _put(0, 100e6);
        usdg.setMode(4, address(safe), abi.encodeCall(ZetcoSafe.depositUSDG, (1e6)));
        vm.prank(owner);
        safe.depositUSDG(10e6);
        assertFalse(usdg.callbackOk());
    }

    function test_tokens_that_lie_or_take_a_fee_are_refused() public {
        for (uint8 m = 1; m < 4; ++m) {
            usdg.setMode(m, address(0), "");
            vm.prank(owner);
            vm.expectRevert();
            safe.depositUSDG(10e6);
        }
        usdg.setMode(0, address(0), "");
        usdg.setFee(100);
        vm.prank(owner);
        vm.expectRevert(ZetcoSafe.TransferFailed.selector);
        safe.depositUSDG(10e6);
        usdg.setFee(0);
        _put(0, 10e6);
        _ask(address(usdg), shop, 10e6);
        vm.warp(T0 + 24 hours);
        for (uint8 m = 1; m < 4; ++m) {
            usdg.setMode(m, address(0), "");
            vm.prank(owner);
            vm.expectRevert(ZetcoSafe.TransferFailed.selector);
            safe.completeWithdrawal(address(usdg));
        }
    }

    function test_wiped_usdg_only_hurts_usdg() public {
        _put(0.1 ether, 100e6);
        _ask(address(usdg), shop, 100e6);
        _ask(ETH, shop, 0.1 ether);
        usdg.wipe(address(safe));
        vm.warp(T0 + 24 hours);
        vm.startPrank(owner);
        vm.expectRevert(ZetcoSafe.TransferFailed.selector);
        safe.completeWithdrawal(address(usdg));
        safe.completeWithdrawal(ETH);
        assertEq(shop.balance, 0.1 ether);
    }

    // -------------------------------------------------------------- factory

    function test_factory_lists_by_role_newest_first() public {
        ZetcoSafe b = _create(owner, makeAddr("g2"), recovery);
        assertEq(factory.safeCount(), 2);
        assertTrue(factory.isSafe(address(b)));
        assertFalse(factory.isSafe(address(this)));
        address[] memory mine = factory.safesOf(owner, 0, 10);
        assertEq(mine.length, 2);
        assertEq(mine[0], address(b));
        assertEq(mine[1], address(safe));
        assertEq(factory.safesOf(owner, 1, 1)[0], address(safe));
        assertEq(factory.safesOf(owner, 2, 5).length, 0);
        assertEq(factory.safesOf(guardian, 0, type(uint256).max).length, 1);
        assertEq(factory.safesCountOf(recovery), 2);
        vm.expectRevert(ZetcoSafeFactory.NotAContract.selector);
        new ZetcoSafeFactory(address(1));
    }

    // ----------------------------------------------------------------- fuzz

    function testFuzz_never_paid_early_never_late(uint256 wait, uint96 amount) public {
        amount = uint96(bound(amount, 1, 0.25 ether));
        wait = bound(wait, 0, 30 days);
        _put(0.25 ether, 0);
        _ask(ETH, shop, amount);
        vm.warp(T0 + wait);
        vm.prank(owner);
        (bool ok,) = address(safe).call(abi.encodeCall(ZetcoSafe.completeWithdrawal, (ETH)));
        assertEq(ok, wait >= 24 hours && wait < 8 days);
        assertEq(shop.balance, ok ? amount : 0);
    }

    function testFuzz_strangers_change_nothing(address who, uint256 pick, address to, uint256 amount) public {
        vm.assume(who != owner && who != guardian && who != recovery);
        _put(0.25 ether, 500e6);
        _ask(ETH, shop, 0.1 ether);
        vm.warp(T0 + 2 days);
        bytes[6] memory calls = [
            abi.encodeCall(ZetcoSafe.requestWithdrawal, (address(usdg), to, amount)),
            abi.encodeCall(ZetcoSafe.completeWithdrawal, (ETH)),
            abi.encodeCall(ZetcoSafe.cancelRequest, (ETH)),
            abi.encodeCall(ZetcoSafe.cancelToRecovery, ()),
            abi.encodeCall(ZetcoSafe.recover, (ETH)),
            abi.encodeCall(ZetcoSafe.confirm, ())
        ];
        vm.prank(who);
        (bool ok,) = address(safe).call(calls[pick % 6]);
        assertFalse(ok);
        assertEq(address(safe).balance, 0.25 ether);
        assertEq(usdg.balanceOf(address(safe)), 500e6);
    }
}
