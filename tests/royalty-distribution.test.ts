import { describe, it, expect, beforeEach } from "vitest";
import { Cl } from "@stacks/transactions";

type SongDetails = { splits: { recipient: string; percentage: number }[] };
type Distribution = { totalStreams: number; totalPayout: number; lastDistribution: number; distributed: boolean };
type Payout = { amount: number; timestamp: number };

class RoyaltyDistributionMock {
  state: {
    distributionFee: number;
    admin: string;
    lockPeriod: number;
    distributions: Map<string, Distribution>;
    payouts: Map<string, Payout>;
  } = {
    distributionFee: 100,
    admin: "ST1TEST",
    lockPeriod: 144,
    distributions: new Map(),
    payouts: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";
  songRegistry: Map<string, SongDetails> = new Map();
  streamTracker: Map<string, number> = new Map();
  escrow: Map<string, number> = new Map();
  stxTransfers: Array<{ amount: number; from: string; to: string }> = [];

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      distributionFee: 100,
      admin: "ST1TEST",
      lockPeriod: 144,
      distributions: new Map(),
      payouts: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
    this.songRegistry = new Map();
    this.streamTracker = new Map();
    this.escrow = new Map();
    this.stxTransfers = [];
  }

  getSongDetails(songHash: string): { ok: boolean; value: SongDetails | null } {
    return { ok: true, value: this.songRegistry.get(songHash) || null };
  }

  getStreamCount(songHash: string): { ok: boolean; value: number | null } {
    return { ok: true, value: this.streamTracker.get(songHash) || null };
  }

  getBalance(songHash: string): { ok: boolean; value: number | null } {
    return { ok: true, value: this.escrow.get(songHash) || null };
  }

  transferToRecipient(songHash: string, recipient: string, amount: number): { ok: boolean; value: boolean } {
    if (!this.escrow.has(songHash) || (this.escrow.get(songHash) || 0) < amount) {
      return { ok: false, value: false };
    }
    this.escrow.set(songHash, (this.escrow.get(songHash) || 0) - amount);
    return { ok: true, value: true };
  }

  setDistributionFee(newFee: number): { ok: boolean; value: boolean } {
    if (this.caller !== this.state.admin || newFee <= 0) return { ok: false, value: false };
    this.state.distributionFee = newFee;
    return { ok: true, value: true };
  }

  setLockPeriod(newPeriod: number): { ok: boolean; value: boolean } {
    if (this.caller !== this.state.admin || newPeriod <= 0) return { ok: false, value: false };
    this.state.lockPeriod = newPeriod;
    return { ok: true, value: true };
  }

  setAdmin(newAdmin: string): { ok: boolean; value: boolean } {
    if (this.caller !== this.state.admin || newAdmin === "SP000000000000000000002Q6VF78") {
      return { ok: false, value: false };
    }
    this.state.admin = newAdmin;
    return { ok: true, value: true };
  }

  distributeRoyalties(songHash: string): { ok: boolean; value: boolean } {
    const songDetails = this.getSongDetails(songHash).value;
    const streamCount = this.getStreamCount(songHash).value;
    const escrowBalance = this.getBalance(songHash).value;
    const distribution = this.state.distributions.get(songHash) || { totalStreams: 0, totalPayout: 0, lastDistribution: 0, distributed: false };

    if (!songDetails || !streamCount || !escrowBalance || streamCount <= 0 || escrowBalance <= 0) {
      return { ok: false, value: false };
    }
    if (distribution.distributed) return { ok: false, value: false };
    if (this.blockHeight < distribution.lastDistribution + this.state.lockPeriod) {
      return { ok: false, value: false };
    }

    const royaltyPerStream = escrowBalance / streamCount;
    let totalPayout = 0;
    for (const split of songDetails.splits) {
      const amount = (royaltyPerStream * split.percentage) / 100;
      if (split.recipient === "SP000000000000000000002Q6VF78" || amount <= 0) {
        return { ok: false, value: false };
      }
      this.transferToRecipient(songHash, split.recipient, amount);
      this.state.payouts.set(`${songHash}-${split.recipient}`, { amount, timestamp: this.blockHeight });
      totalPayout += amount;
    }

    this.state.distributions.set(songHash, {
      totalStreams: streamCount,
      totalPayout: distribution.totalPayout + escrowBalance,
      lastDistribution: this.blockHeight,
      distributed: true,
    });
    this.stxTransfers.push({ amount: this.state.distributionFee, from: this.caller, to: this.state.admin });
    return { ok: true, value: true };
  }

  resetDistribution(songHash: string): { ok: boolean; value: boolean } {
    if (this.caller !== this.state.admin || !this.state.distributions.has(songHash)) {
      return { ok: false, value: false };
    }
    this.state.distributions.set(songHash, { totalStreams: 0, totalPayout: 0, lastDistribution: 0, distributed: false });
    return { ok: true, value: true };
  }

  getDistribution(songHash: string): Distribution | null {
    return this.state.distributions.get(songHash) || null;
  }

  getPayout(songHash: string, recipient: string): Payout | null {
    return this.state.payouts.get(`${songHash}-${recipient}`) || null;
  }
}

describe("RoyaltyDistribution", () => {
  let contract: RoyaltyDistributionMock;

  beforeEach(() => {
    contract = new RoyaltyDistributionMock();
    contract.reset();
    contract.songRegistry.set("song1", { splits: [{ recipient: "ST2ARTIST", percentage: 60 }, { recipient: "ST3COLLAB", percentage: 40 }] });
    contract.streamTracker.set("song1", 1000);
    contract.escrow.set("song1", 10000);
  });

  it("rejects distribution for non-existent song", () => {
    const result = contract.distributeRoyalties("song2");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("rejects distribution if already distributed", () => {
    contract.distributeRoyalties("song1");
    const result = contract.distributeRoyalties("song1");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("rejects distribution during lock period", () => {
    contract.distributeRoyalties("song1");
    contract.blockHeight = 100;
    contract.resetDistribution("song1");
    contract.blockHeight = 200;
    contract.distributeRoyalties("song1");
    contract.blockHeight = 300;
    const result = contract.distributeRoyalties("song1");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("sets distribution fee successfully", () => {
    const result = contract.setDistributionFee(200);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.distributionFee).toBe(200);
  });

  it("rejects distribution fee change by non-admin", () => {
    contract.caller = "ST2FAKE";
    const result = contract.setDistributionFee(200);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("sets lock period successfully", () => {
    const result = contract.setLockPeriod(288);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.lockPeriod).toBe(288);
  });

  it("sets admin successfully", () => {
    const result = contract.setAdmin("ST2NEWADMIN");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.admin).toBe("ST2NEWADMIN");
  });

  it("rejects admin change by non-admin", () => {
    contract.caller = "ST2FAKE";
    const result = contract.setAdmin("ST3NEWADMIN");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("rejects reset by non-admin", () => {
    contract.caller = "ST2FAKE";
    const result = contract.resetDistribution("song1");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("parses Clarity types correctly", () => {
    const songHash = Cl.buffer(Buffer.from("song1"));
    const amount = Cl.uint(100);
    expect(songHash.type).toBe(Cl.buffer(Buffer.from("song1")).type);
    expect(amount.value).toEqual(BigInt(100));
  });
});