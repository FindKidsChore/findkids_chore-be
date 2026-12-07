"use strict";

// Production targeting stays in the operator's command, never in source control.
function readTarget(args = process.argv.slice(2)) {
  const [email, familyId, output] = args;
  if (
    !email ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      familyId || "",
    )
  ) {
    throw new Error(
      "Pass <parent-email> <expected-family-uuid> [output-file].",
    );
  }
  const quote = (value) => "'" + value.replace(/'/g, "'\\''") + "'";
  return {
    email,
    familyId,
    output,
    shellArgs: `${quote(email)} ${quote(familyId)}`,
  };
}

module.exports = { readTarget };
