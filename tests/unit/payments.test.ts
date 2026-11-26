import { describe, expect, it } from "vitest";
import { MOCK_SIGNATURE_HEADER, mockProvider, signMock } from "@/modules/payments/mock-provider";
import { getProvider } from "@/modules/payments/registry";

const body = JSON.stringify({ event_id: "evt_1", tx_ref: "PAY-ABC", status: "succeeded" });
const h = (sig?: string) => new Headers(sig ? { [MOCK_SIGNATURE_HEADER]: sig } : {});

describe("mock provider webhook signature", () => {
  it("accepts a correctly signed body", () => {
    const ev = mockProvider.parseWebhook(body, h(signMock(body)));
    expect(ev).toMatchObject({ eventId: "evt_1", reference: "PAY-ABC", claimedStatus: "succeeded" });
  });
  it("rejects a missing, wrong or malformed signature", () => {
    expect(mockProvider.parseWebhook(body, h())).toBeNull();
    expect(mockProvider.parseWebhook(body, h("00".repeat(32)))).toBeNull();
    expect(mockProvider.parseWebhook(body, h("not-hex"))).toBeNull();
    expect(mockProvider.parseWebhook(body, h(""))).toBeNull();
  });
  it("rejects a body that was changed after signing", () => {
    const sig = signMock(body);
    expect(mockProvider.parseWebhook(body.replace("succeeded", "failed"), h(sig))).toBeNull();
    expect(mockProvider.parseWebhook(body.replace("PAY-ABC", "PAY-XYZ"), h(sig))).toBeNull();
  });
  it("rejects a validly signed body that lacks an event id or reference", () => {
    const bad = JSON.stringify({ status: "succeeded" });
    expect(mockProvider.parseWebhook(bad, h(signMock(bad)))).toBeNull();
    const notJson = "hello";
    expect(mockProvider.parseWebhook(notJson, h(signMock(notJson)))).toBeNull();
  });
});

describe("provider registry", () => {
  it("knows the mock provider and refuses anything else", () => {
    expect(getProvider("mock").isLive).toBe(false);
    expect(() => getProvider("chapa")).toThrow(/not available/);
    expect(() => getProvider("telebirr")).toThrow(/not available/);
  });
});
