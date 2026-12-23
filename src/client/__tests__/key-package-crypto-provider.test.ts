import { bytesToHex } from "@noble/hashes/utils.js";
import { PrivateKeyAccount } from "applesauce-accounts/accounts";
import {
  ciphersuites,
  defaultCryptoProvider,
  type CryptoProvider,
} from "ts-mls";
import { afterEach, describe, expect, it, vi } from "vitest";

import { isGreaseValue } from "../../core/grease.js";
import { getKeyPackage } from "../../core/key-package-event.js";
import { MarmotClient } from "../marmot-client.js";
import { memoryDatabase } from "../../__tests__/helpers/database.js";
import { MockNetwork } from "../../__tests__/helpers/mock-network.js";

describe("key package creation with an injected crypto provider", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // On React Native's Hermes the default provider cannot run (no crypto.subtle),
  // so apps inject their own and nothing may fall back to the default one.
  it("never falls back to the default crypto provider", async () => {
    const getCiphersuiteImpl = defaultCryptoProvider.getCiphersuiteImpl;
    const injected: CryptoProvider = {
      getCiphersuiteImpl: vi.fn((id: number) => getCiphersuiteImpl(id)),
    };
    vi.spyOn(defaultCryptoProvider, "getCiphersuiteImpl").mockImplementation(
      async () => {
        throw new Error("default crypto provider used");
      },
    );

    const network = new MockNetwork();
    const client = new MarmotClient({
      database: memoryDatabase(),
      signer: PrivateKeyAccount.generateNew().signer,
      network,
      clientId: "ab".repeat(32),
      cryptoProvider: injected,
    });
    const created = await client.keyPackages.create({
      relays: ["wss://relay.example.com"],
    });

    expect(network.events[0].tags).toContainEqual([
      "i",
      bytesToHex(created.keyPackageRef),
    ]);
    expect(injected.getCiphersuiteImpl).toHaveBeenCalled();
    // A default provider that fails only shortens the advertised list.
    const { capabilities } = getKeyPackage(network.events[0]).leafNode;
    expect(
      capabilities.ciphersuites.filter((id) => !isGreaseValue(id)),
    ).toEqual(Object.values(ciphersuites));
  });
});
