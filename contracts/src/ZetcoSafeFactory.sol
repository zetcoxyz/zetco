// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {ZetcoSafe} from "./ZetcoSafe.sol";

/// @title ZetcoSafeFactory
/// @notice Creates Safes and remembers which addresses take part in which Safe. It has no owner and no power over any Safe.
contract ZetcoSafeFactory {
    address public immutable usdg;
    /// @notice True only for Safes made here, so the site can refuse a look-alike contract.
    mapping(address safe => bool) public isSafe;
    uint256 public safeCount;
    mapping(address who => address[]) private lists;

    event SafeCreated(address indexed safe, address indexed owner, address indexed guardian, address recovery);

    error NotAContract();

    constructor(address usdg_) {
        if (usdg_.code.length == 0) revert NotAContract();
        usdg = usdg_;
    }

    /// @notice Creates a Safe owned by the caller. The three addresses must differ and can never be changed.
    function createSafe(address guardian, address recovery) external returns (address safe) {
        safe = address(new ZetcoSafe(msg.sender, guardian, recovery, usdg));
        isSafe[safe] = true;
        ++safeCount;
        lists[msg.sender].push(safe);
        lists[guardian].push(safe);
        lists[recovery].push(safe);
        emit SafeCreated(safe, msg.sender, guardian, recovery);
    }

    function safesCountOf(address who) external view returns (uint256) {
        return lists[who].length;
    }

    /// @notice The newest Safes in which `who` has a role, newest first. Anybody may name anybody as guardian, so a list can hold
    ///         Safes of strangers.
    function safesOf(address who, uint256 skip, uint256 take) external view returns (address[] memory out) {
        address[] storage all = lists[who];
        uint256 n = all.length;
        if (skip >= n) return new address[](0);
        uint256 left = n - skip;
        out = new address[](take < left ? take : left);
        for (uint256 i; i < out.length; ++i) out[i] = all[left - 1 - i];
    }
}
