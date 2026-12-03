import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Build 120: choosing iOS's suggested strong password at sign-up left
 * the field frozen, the dots short, and backspace dead. The fields
 * around the password carried no textContentType, so iOS read the next
 * text field as a "confirm password" and filled the generated password
 * there too: into the handle, whose character filter rewrote it on
 * every fill. Each field now says what it is, and the password field is
 * left exactly as iOS fills it.
 */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

/** The JSX of the first <Input …/> or <HandleInput …/> carrying `marker`. */
function field(source: string, marker: string): string {
  const at = source.indexOf(marker);
  expect(at, marker).toBeGreaterThan(-1);
  const start = Math.max(
    source.lastIndexOf("<Input", at),
    source.lastIndexOf("<HandleInput", at),
  );
  const end = source.indexOf("/>", at);
  return source.slice(start, end);
}

describe("sign-up in the app", () => {
  const welcome = read("mobile/src/screens/welcome.tsx");

  it("names the email as the login iOS pairs the new password with", () => {
    const email = field(welcome, 'placeholder="Email address"');
    expect(email).toContain('textContentType="username"');
    expect(email).toContain('autoComplete="email"');
  });

  it("asks for a new password iOS can generate, and leaves it untouched", () => {
    const password = field(welcome, 'placeholder="Password (at least 8 characters)"');
    expect(password).toContain("secureTextEntry");
    expect(password).toContain('textContentType="newPassword"');
    expect(password).toContain('autoComplete="new-password"');
    expect(password).toContain('passwordRules="minlength: 8;"');
    /* Nothing that truncates a 20-character strong password or
       rewrites it on change. */
    expect(password).not.toContain("maxLength");
    expect(password).toContain("onChangeText={setPassword}");
  });

  it("types the name and handle, so neither is taken for a confirm field", () => {
    expect(field(welcome, 'placeholder="Your name"')).toContain(
      'textContentType="name"',
    );
    expect(field(welcome, 'placeholder="your_handle"')).toContain(
      'textContentType="nickname"',
    );
  });
});

describe("sign-in in the app", () => {
  const signIn = read("mobile/src/screens/sign-in.tsx");

  it("offers the saved password for the saved username", () => {
    expect(field(signIn, 'placeholder="Email"')).toContain(
      'textContentType="username"',
    );
    const password = field(signIn, 'placeholder="Password"');
    expect(password).toContain('textContentType="password"');
    expect(password).toContain('autoComplete="current-password"');
  });
});

describe("the website's forms", () => {
  it("keep the same pairing", () => {
    const signup = read("src/components/auth/signup-form.tsx");
    expect(signup).toContain('autoComplete="username"');
    expect(signup).toContain('autoComplete="new-password"');
    expect(read("src/components/auth/password-sign-in-form.tsx")).toContain(
      'autoComplete="current-password"',
    );
  });
});
