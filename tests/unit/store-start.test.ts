import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

/*
 * The store signup pass (2026-12-25): one door for a shop owner at
 * /stores/start. Claim a listed shop or add one, free; Ultra after.
 */

const read = (path: string) => readFileSync(path, "utf8");

/* ------------------------------------------------------------------ */
/* A small fake of the service-role client: records every call, and    */
/* answers from `respond`.                                             */
/* ------------------------------------------------------------------ */

type Call = {
  table: string;
  op: "select" | "insert" | "update" | "upsert" | "delete";
  payload?: unknown;
  columns?: string;
  filters: [string, unknown][];
};

const calls: Call[] = [];
let respond: (call: Call) => { data: unknown; error: unknown } = () => ({
  data: null,
  error: null,
});

function from(table: string) {
  const call: Call = { table, op: "select", filters: [] };
  calls.push(call);
  const answer = () => Promise.resolve(respond(call));
  const chain: Record<string, unknown> = {
    select(columns: string) {
      if (call.op === "select") call.columns = columns;
      return chain;
    },
    insert(payload: unknown) {
      call.op = "insert";
      call.payload = payload;
      return chain;
    },
    update(payload: unknown) {
      call.op = "update";
      call.payload = payload;
      return chain;
    },
    upsert(payload: unknown) {
      call.op = "upsert";
      call.payload = payload;
      return chain;
    },
    delete() {
      call.op = "delete";
      return chain;
    },
    eq(key: string, value: unknown) {
      call.filters.push([key, value]);
      return chain;
    },
    in: () => chain,
    is: () => chain,
    ilike: () => chain,
    order: () => chain,
    limit: () => chain,
    maybeSingle: answer,
    single: answer,
    then: (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) =>
      answer().then(ok, bad),
  };
  return chain;
}

const generateLink = vi.fn();
const createUser = vi.fn();
const getUserById = vi.fn();
const sendEmail = vi.fn();
const ensureAuthUser = vi.fn();
const generateSetupLink = vi.fn();
const createCheckoutSession = vi.fn();
const verifyOtp = vi.fn();

vi.mock("@/lib/supabase/admin", () => ({
  isSupabaseConfigured: () => true,
  getSupabaseAdmin: () => ({
    from,
    auth: { admin: { generateLink, createUser, getUserById } },
  }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ auth: { verifyOtp } }),
}));
vi.mock("@/lib/email/client", () => ({
  sendEmail: (...a: unknown[]) => sendEmail(...a),
}));
vi.mock("@/lib/auth/provision", () => ({
  ensureAuthUser: (...a: unknown[]) => ensureAuthUser(...a),
}));
vi.mock("@/lib/auth/invite-link", () => ({
  generateSetupLink: (...a: unknown[]) => generateSetupLink(...a),
}));
vi.mock("@/lib/billing/stripe", () => ({
  createCheckoutSession: (...a: unknown[]) => createCheckoutSession(...a),
}));
vi.mock("@/lib/site", async (original) => ({
  ...(await original<typeof import("@/lib/site")>()),
  siteUrl: () => "https://cardflare.gg",
}));

const { approveClaim } = await import("@/lib/stores/claims");
const { claimAsAccount } = await import("@/lib/stores/store-start");
const { createStoreForUser } = await import("@/lib/stores/self-serve");
const rules = await import("@/lib/stores/store-start-rules");
const { flowNext, startPathFor } = await import("@/lib/stores/store-start-schema");

beforeEach(() => {
  calls.length = 0;
  vi.clearAllMocks();
  respond = () => ({ data: null, error: null });
  sendEmail.mockResolvedValue({ status: "sent", id: "e1" });
  ensureAuthUser.mockResolvedValue(true);
  generateSetupLink.mockResolvedValue("https://cardflare.gg/auth/confirm?token_hash=t");
  generateLink.mockResolvedValue({
    data: { properties: { email_otp: "123456" } },
    error: null,
  });
});

/* ------------------------------------------------------------------ */

describe("the words", () => {
  it("are the app's, byte for byte", () => {
    expect(read("mobile/src/store-start-copy.ts")).toBe(
      read("src/lib/stores/store-start-copy.ts"),
    );
  });
});

describe("when a claim approves itself: the domain match", () => {
  const { domainMatchApproves } = rules;

  it("matches the shop's own domain, www or not", () => {
    expect(domainMatchApproves("dana@moxvalley.com", "https://www.moxvalley.com")).toBe(
      true,
    );
    expect(domainMatchApproves("dana@moxvalley.com", "moxvalley.com/contact")).toBe(
      true,
    );
    expect(domainMatchApproves("DANA@MoxValley.com", "http://MOXVALLEY.COM:443/")).toBe(
      true,
    );
  });

  it("reads subdomains on either side as the same registrable domain", () => {
    expect(
      domainMatchApproves("dana@mail.moxvalley.com", "https://moxvalley.com"),
    ).toBe(true);
    expect(
      domainMatchApproves("dana@moxvalley.com", "https://shop.moxvalley.com"),
    ).toBe(true);
    expect(
      domainMatchApproves("dana@moxvalley.co.uk", "https://www.moxvalley.co.uk"),
    ).toBe(true);
    /* Two shops under one country suffix are not one domain. */
    expect(domainMatchApproves("dana@other.co.uk", "https://moxvalley.co.uk")).toBe(
      false,
    );
  });

  it("never approves on free mail, or a website on a shared host", () => {
    for (const email of [
      "dana@gmail.com",
      "dana@yahoo.com",
      "dana@yahoo.co.uk",
      "dana@outlook.com",
      "dana@icloud.com",
      "dana@hotmail.fr",
      "dana@aol.com",
      "dana@proton.me",
      "dana@protonmail.com",
    ]) {
      const domain = email.split("@")[1];
      expect(domainMatchApproves(email, `https://${domain}`), email).toBe(false);
    }
    expect(
      domainMatchApproves("x@facebook.com", "https://facebook.com/moxvalley"),
    ).toBe(false);
  });

  it("does not match lookalikes or a missing website", () => {
    expect(domainMatchApproves("dana@moxvalley.co", "https://moxvalley.com")).toBe(
      false,
    );
    expect(domainMatchApproves("dana@notmoxvalley.com", "https://moxvalley.com")).toBe(
      false,
    );
    expect(domainMatchApproves("dana@moxvalley.com", null)).toBe(false);
    expect(domainMatchApproves("not-an-address", "https://moxvalley.com")).toBe(false);
  });

  it("only trusts an address a provider verified", () => {
    const google = {
      email: "dana@moxvalley.com",
      identities: [
        {
          provider: "google",
          identity_data: { email: "dana@moxvalley.com", email_verified: true },
        },
      ],
    };
    expect(rules.emailIsProven(google)).toBe(true);
    /* A password account is created confirmed without a round trip. */
    expect(
      rules.emailIsProven({
        email: "dana@moxvalley.com",
        identities: [
          { provider: "email", identity_data: { email: "dana@moxvalley.com" } },
        ],
      }),
    ).toBe(false);
    expect(
      rules.emailIsProven({
        ...google,
        identities: [{ provider: "google", identity_data: { email: "else@x.com" } }],
      }),
    ).toBe(false);
  });
});

describe("is this shop already listed?", () => {
  it("sees through generic words, punctuation and case", () => {
    expect(rules.namesLookAlike("Mox Valley Games", "Mox Valley")).toBe(true);
    expect(rules.namesLookAlike("Dragon's Lair Comics & Games", "Dragons Lair")).toBe(
      true,
    );
    expect(rules.namesLookAlike("Mox Valley", "Mox Boxing")).toBe(false);
    expect(rules.citiesMatch("St. Louis", "saint louis")).toBe(true);
    expect(rules.citiesMatch("Austin", "Dallas")).toBe(false);
  });
});

/* ------------------------------------------------------------------ */

function claimRow(userId: string | null) {
  return {
    id: "claim-1",
    store_id: "store-1",
    claimant_email: "Dana@MoxValley.com",
    state: "pending",
    claimant_user_id: userId,
  };
}

describe("approving a claim hands the shop over", () => {
  it("makes a signed-in claimant the owner and emails them into setup", async () => {
    respond = (call) => {
      if (call.table === "store_claims" && call.op === "select")
        return { data: claimRow("user-1"), error: null };
      if (call.table === "stores" && call.op === "select")
        return { data: { id: "store-1", name: "Mox Valley" }, error: null };
      return { data: null, error: null };
    };

    const result = await approveClaim("claim-1", {
      reviewerId: null,
      autoApproved: true,
    });

    expect(result).toMatchObject({ ok: true, handover: "member", storeId: "store-1" });

    const store = calls.find((c) => c.table === "stores" && c.op === "update");
    expect(store?.payload).toMatchObject({
      claim_status: "claimed",
      contact_email: "dana@moxvalley.com",
    });
    const member = calls.find((c) => c.table === "store_members");
    expect(member?.op).toBe("upsert");
    expect(member?.payload).toEqual({
      store_id: "store-1",
      user_id: "user-1",
      role: "owner",
    });
    expect(calls.some((c) => c.table === "store_invites")).toBe(false);

    const review = calls.find((c) => c.table === "store_claims" && c.op === "update");
    expect(review?.payload).toMatchObject({ state: "approved", auto_approved: true });

    expect(sendEmail).toHaveBeenCalledTimes(1);
    const message = sendEmail.mock.calls[0][0];
    expect(message.to).toBe("dana@moxvalley.com");
    expect(message.subject).toContain("You're in");
    expect(message.text).toContain("https://cardflare.gg/store/setup?as=store-1");
    expect(generateSetupLink).not.toHaveBeenCalled();
  });

  it("invites an anonymous claimant's address, so sign-in and resend both work", async () => {
    respond = (call) => {
      if (call.table === "store_claims" && call.op === "select")
        return { data: claimRow(null), error: null };
      if (call.table === "stores" && call.op === "select")
        return { data: { id: "store-1", name: "Mox Valley" }, error: null };
      return { data: null, error: null };
    };

    const result = await approveClaim("claim-1", { reviewerId: "admin-1" });

    expect(result).toMatchObject({ ok: true, handover: "invited" });
    expect(ensureAuthUser).toHaveBeenCalledWith("dana@moxvalley.com");
    const invite = calls.find((c) => c.table === "store_invites");
    expect(invite?.op).toBe("insert");
    expect(invite?.payload).toEqual({
      store_id: "store-1",
      email: "dana@moxvalley.com",
      invited_by: "admin-1",
    });
    expect(calls.some((c) => c.table === "store_members")).toBe(false);
    expect(generateSetupLink).toHaveBeenCalledWith("dana@moxvalley.com");
    expect(sendEmail.mock.calls[0][0].text).toContain(
      "https://cardflare.gg/auth/confirm?token_hash=t",
    );
  });

  it("still approves on a database without the new columns (42703)", async () => {
    let claimReads = 0;
    respond = (call) => {
      if (call.table === "store_claims" && call.op === "select") {
        claimReads += 1;
        return claimReads === 1
          ? { data: null, error: { code: "42703", message: "no column" } }
          : { data: { ...claimRow(null), claimant_user_id: undefined }, error: null };
      }
      if (call.table === "store_claims" && call.op === "update") {
        return (call.payload as { auto_approved?: boolean }).auto_approved !== undefined
          ? { data: null, error: { code: "42703", message: "no column" } }
          : { data: null, error: null };
      }
      if (call.table === "stores" && call.op === "select")
        return { data: { id: "store-1", name: "Mox Valley" }, error: null };
      return { data: null, error: null };
    };

    const result = await approveClaim("claim-1", { reviewerId: "admin-1" });
    expect(result.ok).toBe(true);
  });

  it("is the admin's Approve too", () => {
    const claims = read("src/lib/stores/claims.ts");
    expect(claims).toContain(
      "return approveClaim(claimId, { reviewerId, reviewNote })",
    );
  });
});

describe("a claim made signed in", () => {
  function storeAt(website: string | null) {
    respond = (call) => {
      if (
        call.table === "stores" &&
        call.op === "select" &&
        call.columns?.includes("listing_state")
      )
        return {
          data: {
            id: "store-1",
            name: "Mox Valley",
            website,
            listing_state: "published",
            claim_status: "unclaimed",
          },
          error: null,
        };
      if (
        call.table === "store_claims" &&
        call.op === "select" &&
        call.columns === "id"
      )
        return { data: [], error: null };
      if (call.table === "store_claims" && call.op === "insert")
        return { data: { id: "claim-1" }, error: null };
      if (call.table === "store_claims" && call.op === "select")
        return { data: claimRow("user-1"), error: null };
      if (call.table === "stores" && call.op === "select")
        return { data: { id: "store-1", name: "Mox Valley" }, error: null };
      return { data: null, error: null };
    };
  }
  const fields = {
    claimantName: "Dana",
    claimantRole: "Owner",
    businessEmail: "",
    notes: "",
  };

  it("is tied to the account and its own address", async () => {
    storeAt(null);
    const outcome = await claimAsAccount(
      "store-1",
      { id: "user-1", email: "dana@gmail.com", identities: [] },
      fields,
    );
    expect(outcome.kind).toBe("pending");
    const insert = calls.find((c) => c.table === "store_claims" && c.op === "insert");
    expect(insert?.payload).toMatchObject({
      claimant_user_id: "user-1",
      claimant_email: "dana@gmail.com",
    });
  });

  it("approves at once on a verified address at the shop's domain", async () => {
    storeAt("https://www.moxvalley.com");
    const outcome = await claimAsAccount(
      "store-1",
      {
        id: "user-1",
        email: "dana@moxvalley.com",
        identities: [
          {
            provider: "google",
            identity_data: { email: "dana@moxvalley.com", email_verified: true },
          } as never,
        ],
      },
      fields,
    );
    expect(outcome).toEqual({ kind: "approved", storeId: "store-1" });
    expect(calls.some((c) => c.table === "store_members" && c.op === "upsert")).toBe(
      true,
    );
  });

  it("emails a code when the address is at the domain but unproven", async () => {
    storeAt("https://moxvalley.com");
    const outcome = await claimAsAccount(
      "store-1",
      { id: "user-1", email: "dana@moxvalley.com", identities: [] },
      fields,
    );
    expect(outcome.kind).toBe("code-sent");
    expect(generateLink).toHaveBeenCalledWith({
      type: "recovery",
      email: "dana@moxvalley.com",
    });
    expect(sendEmail.mock.calls[0][0].text).toContain("123456");
    expect(calls.some((c) => c.table === "store_members")).toBe(false);
  });

  it("goes to a person on free mail, whatever the website", async () => {
    storeAt("https://gmail.com");
    const outcome = await claimAsAccount(
      "store-1",
      {
        id: "user-1",
        email: "dana@gmail.com",
        identities: [
          {
            provider: "google",
            identity_data: { email: "dana@gmail.com", email_verified: true },
          } as never,
        ],
      },
      fields,
    );
    expect(outcome.kind).toBe("pending");
  });
});

describe("adding a shop that is not listed", () => {
  it("makes a free, published store owned by the account, with no Stripe", async () => {
    respond = (call) =>
      call.table === "stores" && call.op === "insert"
        ? { data: { id: "store-9" }, error: null }
        : { data: null, error: null };

    const result = await createStoreForUser("user-1", {
      storeName: "Mox Valley",
      email: "dana@gmail.com",
      city: "Austin",
    });

    expect(result).toEqual({ ok: true, storeId: "store-9" });
    const store = calls.find((c) => c.table === "stores" && c.op === "insert");
    expect(store?.payload).toMatchObject({
      name: "Mox Valley",
      tier: "free",
      listing_state: "published",
      claim_status: "claimed",
    });
    const member = calls.find((c) => c.table === "store_members");
    expect(member?.payload).toEqual({
      store_id: "store-9",
      user_id: "user-1",
      role: "owner",
    });
    expect(createCheckoutSession).not.toHaveBeenCalled();
    expect(createUser).not.toHaveBeenCalled();
  });

  it("goes straight into setup, after an 'Is this yours?' check", () => {
    const actions = read("src/lib/stores/store-start-actions.ts");
    expect(actions).not.toContain("@/lib/billing");
    expect(actions).toContain("redirect(`/store/setup?as=${created.storeId}`)");
    expect(actions).toContain('if (text(formData, "confirmNew") !== "1")');
    expect(actions).toContain('return { status: "duplicates", matches, values }');
    /* Rate-limited like the trial form, and per account. */
    expect(actions).toContain("`store-signup:${await clientKey()}`");
    expect(actions).toContain("`store-add:${viewer.user.id}`");
    expect(actions).toContain("`claim:${await clientKey()}`");
  });
});

describe("the flow", () => {
  const page = read("src/app/stores/start/page.tsx");

  it("lets anyone signed in skip the account step, a player included", () => {
    /* The only condition on the account step is being signed out. */
    expect(page).toContain(
      'const user = viewer.kind === "anonymous" ? null : viewer.user;',
    );
    expect(page).toMatch(/user \? \(\s*<ClaimShopForm/);
    expect(page).toMatch(/body = user \? \(\s*<section aria-labelledby="add-title"/);
    expect(page).not.toMatch(/viewer\.kind === "player"[^\n]*AccountStep/);
  });

  it("brings Apple, Google and the email form back to the same shop", () => {
    expect(page).toContain("<ProviderButtons next={next} />");
    expect(page).toContain("<AccountForm next={next} />");
    expect(startPathFor({ claim: "abc-123" })).toBe("/stores/start?claim=abc-123");
    expect(startPathFor({ add: true })).toBe("/stores/start?add=1");
    expect(flowNext("/stores/start?claim=abc-123")).toBe("/stores/start?claim=abc-123");
    expect(flowNext("https://evil.example/stores/start")).toBe("/stores/start");
    expect(flowNext("/admin")).toBe("/stores/start");
  });

  it("signs an existing address in rather than turning it away", () => {
    const actions = read("src/lib/stores/store-start-actions.ts");
    expect(actions).toContain("isAlreadyRegistered(createError)");
    expect(actions).toContain("supabase.auth.signInWithPassword");
    expect(actions).toContain("await claimPendingInvite(data.user)");
  });

  it("says where a claim stands, here and on the console", () => {
    expect(page).toContain("<ClaimStatus claim={mine} />");
    const console = read("src/app/store/page.tsx");
    expect(console).toContain("<ClaimStatus claim={waiting} />");
    expect(console).toContain("{CLAIM_APPROVED_TITLE}");
  });
});

describe("free first, Ultra after", () => {
  it("/ultra opens the one door instead of a dead end", () => {
    const ultra = read("src/app/ultra/page.tsx");
    expect(ultra).not.toContain("<UltraSignupForm");
    expect(ultra).toContain("<ButtonLink href={STORE_START_PATH}");
    expect(ultra).toContain("Get started free");
    /* A store already here keeps the trial button. */
    expect(ultra).toContain("action={startUltraCheckoutAction}");
    expect(read("src/lib/stores/ultra-actions.ts")).not.toContain(
      "Sign in, then start Ultra from your store console.",
    );
  });
});

describe("the entrances", () => {
  it("an unclaimed store page opens the flow on that shop", () => {
    const listing = read("src/app/s/[storeId]/page.tsx");
    expect(listing).toContain("{IS_THIS_YOURS}");
    expect(listing).toContain("{CLAIM_IT}");
    expect(listing).toContain("`${STORE_START_PATH}?claim=${store.storeId}`");
    expect(read("src/app/s/[storeId]/claim/page.tsx")).toContain(
      "redirect(startPathFor({ claim: store.storeId }))",
    );
  });

  it("the footer and Settings offer it", () => {
    for (const file of [
      "src/components/layout/site-footer.tsx",
      "src/app/profile/settings/settings-content.tsx",
    ]) {
      const source = read(file);
      expect(source, file).toContain("{RUN_A_STORE}");
      expect(source, file).toContain("{GET_SET_UP}");
      expect(source, file).toContain("href={STORE_START_PATH}");
    }
  });
});

describe("the migration", () => {
  const sql = read("supabase/migrations/20261225110000_store_signup.sql");

  it("adds the claimant's account and the auto-approved flag, with a rollback", () => {
    expect(sql).toMatch(
      /add column if not exists claimant_user_id uuid\s+references auth\.users \(id\) on delete set null/,
    );
    expect(sql).toContain(
      "add column if not exists auto_approved boolean not null default false",
    );
    expect(sql).toContain("create index if not exists store_claims_claimant_user_idx");
    expect(sql).toContain("To roll back");
    expect(sql).toContain("drop column if exists claimant_user_id");
    expect(sql.trim().endsWith("commit;")).toBe(true);
  });

  it("is typed, and a claimant cannot insert one pre-approved", () => {
    const types = read("src/lib/supabase/types.ts");
    expect(types).toContain("claimant_user_id: string | null;");
    expect(types).toContain("auto_approved: boolean;");
    expect(types).toMatch(/\| "auto_approved"\n> & \{/);
  });
});
