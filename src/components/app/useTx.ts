"use client";

import { useCallback, useState } from "react";
import { useWallet } from "@/components/wallet/WalletProvider";
import { explain, waitForReceipt, type ReceiptLog } from "@/lib/client";

export type TxState = { step: "idle" | "sign" | "wallet" | "mining" | "done" | "error"; hash?: string; message?: string };
export type Sent = { logs: ReceiptLog[]; hash: string; contractAddress: string | null };

/** One transaction at a time: asks the wallet, waits for the receipt, and keeps a plain-word state. */
export function useTx() {
  const { sendTransaction } = useWallet();
  const [state, setState] = useState<TxState>({ step: "idle" });
  const run = useCallback(
    async (to: string | undefined, data: string, value = 0n): Promise<Sent | null> => {
      setState({ step: "wallet" });
      let hash = "";
      try {
        hash = await sendTransaction({ ...(to ? { to } : {}), data, ...(value ? { value } : {}) });
        setState({ step: "mining", hash });
        const r = await waitForReceipt(hash);
        if (!r.ok) {
          setState({ step: "error", hash, message: "The transaction was mined but refused by the contract. Only the network fee was spent." });
          return null;
        }
        setState({ step: "done", hash });
        return { logs: r.logs, hash, contractAddress: r.contractAddress };
      } catch (e) {
        setState({ step: "error", ...(hash ? { hash } : {}), message: explain(e) });
        return null;
      }
    },
    [sendTransaction],
  );
  return { state, setState, run, busy: state.step === "sign" || state.step === "wallet" || state.step === "mining" };
}
