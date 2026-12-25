import type { Abi } from "viem";
import { parseAbi } from "viem";
import factory from "@/lib/contracts/factory-abi.json";
import pay from "@/lib/contracts/pay-abi.json";
import safe from "@/lib/contracts/safe-abi.json";

/* ABIs written by scripts/contracts-artifacts.mjs from the forge build, plus the outside contracts the site talks to. */
export const PAY_ABI = pay as Abi;
export const SAFE_ABI = safe as Abi;
export const FACTORY_ABI = factory as Abi;

export const USDG_ABI = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address,address) view returns (uint256)",
  "function nonces(address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)",
  "function transfer(address,uint256) returns (bool)",
  "function receiveWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce,uint8 v,bytes32 r,bytes32 s)",
  "event Transfer(address indexed from,address indexed to,uint256 value)",
]) as Abi;

export const REGISTRY_ABI = parseAbi([
  "function registerKeys(uint256 schemeId, bytes stealthMetaAddress)",
  "function stealthMetaAddressOf(address registrant, uint256 schemeId) view returns (bytes)",
]) as Abi;

export const MULTICALL_ABI = parseAbi([
  "struct Call3 { address target; bool allowFailure; bytes callData; }",
  "struct Result { bool success; bytes returnData; }",
  "function aggregate3(Call3[] calls) payable returns (Result[] returnData)",
  "function getEthBalance(address) view returns (uint256)",
  "function getCurrentBlockTimestamp() view returns (uint256)",
]) as Abi;
