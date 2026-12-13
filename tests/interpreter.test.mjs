import assert from "node:assert/strict";
import test from "node:test";
import { compileMips, runMunch, traceMunch } from "../munch-interpreter.mjs";

test("suppresses earlier burp output when a later error occurs", () => {
  const semantic = runMunch(`hungry eat
  burp "must not appear".
  burp missing.
  bite char label = "ok".
  digest label = 5.
full`);

  assert.equal(semantic.exitCode, 1);
  assert.equal(semantic.stdout, "");
  assert.match(semantic.stderr, /undeclared variable 'missing'/);
  assert.match(semantic.stderr, /cannot store a number in char variable 'label'/);

  const runtime = runMunch(`hungry eat
  burp "must not appear".
  burp 10 / 0.
full`);

  assert.equal(runtime.exitCode, 1);
  assert.equal(runtime.stdout, "");
  assert.match(runtime.stderr, /ERROR LINE 3: division by zero/);

  const trace = traceMunch(`hungry eat
  burp "must not appear".
  burp missing.
full`);

  assert.equal(trace.stdout, "");
  assert.equal(trace.steps.some((step) => step.kind === "print"), false);
});

test("suppresses earlier burp output on lexical and syntax errors", () => {
  const lexical = runMunch(`hungry eat
  burp "must not appear".
  @
full`);
  assert.equal(lexical.stdout, "");
  assert.match(lexical.stderr, /Invalid Character/);

  const syntax = runMunch(`hungry eat
  burp "must not appear"
full`);
  assert.equal(syntax.stdout, "");
  assert.match(syntax.stderr, /syntax error/);
});

test("translates only integer literals in the DADDIU immediate range", () => {
  const boundary = compileMips("hungry eat burp 32767. full");
  assert.equal(boundary.exitCode, 0);
  assert.match(boundary.assembly, /DADDIU R1, R0, #32767/);
  assert.doesNotMatch(boundary.assembly, /\b(?:LUI|ORI)\b/);

  const tooLarge = compileMips("hungry eat burp 32768. full");
  assert.equal(tooLarge.exitCode, 1);
  assert.equal(tooLarge.assembly, "");
  assert.equal(tooLarge.binaryHex, "");
  assert.match(tooLarge.stderr, /number too big to translate/);
});

test("uses a fresh register for every print temporary until R31 is exhausted", () => {
  const declarations = Array.from({ length: 7 }, (_, index) => `bite int v${index + 1}.`);
  const compileWithPrints = (count) => compileMips([
    "hungry eat",
    ...declarations,
    ...Array.from({ length: count }, () => "burp 1."),
    "full",
  ].join("\n"));

  const fits = compileWithPrints(23);
  assert.equal(fits.exitCode, 0);
  assert.equal(fits.stderr, "");

  const exceeds = compileWithPrints(24);
  assert.equal(exceeds.exitCode, 1);
  assert.match(exceeds.stderr, /exceeded input \(all registers up to R31 are in use\)/);
});
