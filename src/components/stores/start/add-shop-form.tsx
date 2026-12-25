"use client";

import Link from "next/link";
import { useActionState } from "react";
import { ArrowRight, BadgeCheck } from "lucide-react";

import { TextInput } from "@/components/ui/controls";
import { Field, describedBy, fieldIds } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { storeHandleLabel, storePath } from "@/lib/stores/store-handle";
import { addShopAction } from "@/lib/stores/store-start-actions";
import {
  ADD_YOUR_SHOP,
  ALREADY_CLAIMED,
  CLAIM_THIS_SHOP,
  STORE_START_PATH,
} from "@/lib/stores/store-start-copy";
import { ADD_SHOP_IDLE, type AddShopState } from "@/lib/stores/store-start-schema";

/**
 * A shop the directory does not have: the name and the town, the
 * address if they like. Free, live, and straight into setup. If the
 * name and town look like a shop we already list, that listing is
 * offered first ("Is this yours?"), with one tap to say it is not.
 */
export function AddShopForm() {
  const [state, action] = useActionState<AddShopState, FormData>(
    addShopAction,
    ADD_SHOP_IDLE,
  );
  const values = state.status === "idle" ? {} : state.values;

  if (state.status === "duplicates") {
    return (
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold text-text-primary">Is this yours?</h2>
          <p className="text-sm text-text-secondary">
            We already list a shop like {values.storeName}. Claim it rather than adding
            a second one, and your followers stay in one place.
          </p>
        </div>

        <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface">
          {state.matches.map((shop) => (
            <li key={shop.storeId} className="flex items-center gap-3 px-4 py-3.5">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <p className="truncate font-semibold text-text-primary">{shop.name}</p>
                <p className="truncate text-xs text-text-muted">
                  {[
                    storeHandleLabel(shop.handle),
                    [shop.city, shop.region].filter(Boolean).join(", "),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              {shop.claimed ? (
                <Link
                  href={storePath(shop)}
                  className="flex shrink-0 items-center gap-1 text-xs font-medium text-text-muted hover:text-text-secondary"
                >
                  <BadgeCheck className="size-3.5" aria-hidden="true" />
                  {ALREADY_CLAIMED}
                </Link>
              ) : (
                <Link
                  href={`${STORE_START_PATH}?claim=${shop.storeId}`}
                  className="flex shrink-0 items-center gap-1 rounded-full bg-accent px-3.5 py-2 text-xs font-semibold text-accent-contrast hover:bg-accent-hover"
                >
                  {CLAIM_THIS_SHOP}
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              )}
            </li>
          ))}
        </ul>

        <form action={action}>
          <input type="hidden" name="storeName" value={values.storeName ?? ""} />
          <input type="hidden" name="city" value={values.city ?? ""} />
          <input type="hidden" name="region" value={values.region ?? ""} />
          <input type="hidden" name="address" value={values.address ?? ""} />
          <input type="hidden" name="confirmNew" value="1" />
          <SubmitButton
            label="None of these. Add mine"
            pendingLabel="Adding your shop…"
            variant="secondary"
            size="lg"
            className="w-full"
          />
        </form>
      </div>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <Field name="storeName" label="Shop name">
        <TextInput
          {...fieldIds("storeName")}
          name="storeName"
          defaultValue={values.storeName ?? ""}
          required
          maxLength={120}
          autoComplete="organization"
          aria-describedby={describedBy("storeName", false, false)}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="city" label="City">
          <TextInput
            {...fieldIds("city")}
            name="city"
            defaultValue={values.city ?? ""}
            required
            maxLength={80}
            autoComplete="address-level2"
            aria-describedby={describedBy("city", false, false)}
          />
        </Field>
        <Field name="region" label="State or region" hint="Optional">
          <TextInput
            {...fieldIds("region")}
            name="region"
            defaultValue={values.region ?? ""}
            maxLength={80}
            autoComplete="address-level1"
            aria-describedby={describedBy("region", false, true)}
          />
        </Field>
      </div>
      <Field
        name="address"
        label="Street address"
        hint="Optional. Helps players find you."
      >
        <TextInput
          {...fieldIds("address")}
          name="address"
          defaultValue={values.address ?? ""}
          maxLength={160}
          autoComplete="street-address"
          aria-describedby={describedBy("address", false, true)}
        />
      </Field>

      {state.status === "error" && (
        <p role="alert" className="text-sm text-danger">
          {state.message}
        </p>
      )}

      <SubmitButton
        label={ADD_YOUR_SHOP}
        pendingLabel="Adding your shop…"
        size="lg"
        className="w-full"
      />
      <p className="text-center text-xs text-text-muted">
        Free. Your shop is live the moment you add it.
      </p>
    </form>
  );
}
