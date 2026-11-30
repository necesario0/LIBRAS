import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SIGN_UP_MESSAGES, signUpRequestSchema } from "@libras/shared";
import { buildSignUpRequest } from "../src/sign-up/request";
import type { SignUpDraft } from "../src/sign-up/SignUpContext";

/** A draft filled in up to the email step, as a person who chose `accountType` leaves it. */
function draft(patch: Partial<SignUpDraft>): SignUpDraft {
  return {
    accountType: "umak_student",
    firstName: "Cobby",
    middleName: "",
    lastName: "Baldonado",
    studentNumber: "",
    facultyNumber: "",
    employeeNumber: "",
    college: undefined,
    validIdNumber: "",
    idType: undefined,
    institution: "",
    yearGraduated: undefined,
    alumniIdNumber: "",
    contactNumber: "",
    username: "cobby_b",
    password: "a-long-password",
    confirmPassword: "a-long-password",
    email: "cobby@umak.edu.ph",
    acceptedTerms: true,
    ...patch,
  };
}

const common = {
  email: "cobby@umak.edu.ph",
  password: "a-long-password",
  firstName: "Cobby",
  middleName: "",
  lastName: "Baldonado",
  username: "cobby_b",
  contactNumber: "",
  acceptedTerms: true,
};

/** The issues the API would answer with for this body, or [] when it accepts it. */
function refusals(body: unknown): string[] {
  const parsed = signUpRequestSchema.safeParse(body);
  return parsed.success ? [] : parsed.error.issues.map((issue) => issue.message);
}

describe("the sign-up body the app sends for each Account Type", () => {
  it("sends a UMAK Student's student number and college, with either campus prefix (K or A)", () => {
    for (const studentNumber of ["K12256165", "A12256165"]) {
      const body = buildSignUpRequest(draft({ accountType: "umak_student", studentNumber, college: "CCIS", facultyNumber: "F1" }));
      assert.deepEqual(body, { ...common, accountType: "umak_student", details: { studentNumber, college: "CCIS" } });
      assert.deepEqual(refusals(body), [], studentNumber);
    }
  });

  it("sends a Faculty member's faculty number and college, and nothing another type collects", () => {
    const body = buildSignUpRequest(
      draft({ accountType: "faculty", facultyNumber: "F123456789", college: "ION", studentNumber: "K12256165", employeeNumber: "E1" }),
    );
    assert.deepEqual(body, { ...common, accountType: "faculty", details: { facultyNumber: "F123456789", college: "ION" } });
    assert.deepEqual(refusals(body), []);
  });

  it("sends an NTP / Employee's employee number and college, and nothing another type collects", () => {
    const body = buildSignUpRequest(
      draft({ accountType: "ntp_employee", employeeNumber: "E123456789", college: "CCIS", facultyNumber: "F123456789" }),
    );
    assert.deepEqual(body, { ...common, accountType: "ntp_employee", details: { employeeNumber: "E123456789", college: "CCIS" } });
    assert.deepEqual(refusals(body), []);
  });

  it("sends an Alumni's graduation year and alumni ID number, with an email that is not UMAK", () => {
    const body = buildSignUpRequest(
      draft({ accountType: "alumni", yearGraduated: "2025-2026", alumniIdNumber: "123456789", email: "cobby@example.org", college: "CCIS" }),
    );
    assert.deepEqual(body, {
      ...common,
      email: "cobby@example.org",
      accountType: "alumni",
      details: { yearGraduated: "2025-2026", alumniIdNumber: "123456789" },
    });
    assert.deepEqual(refusals(body), []);
  });

  it("sends a Visitor's valid ID, its type only when one was picked, and the institution", () => {
    const visitor = { accountType: "visitor", validIdNumber: "123456789", institution: "Far Eastern University", contactNumber: "09034984958" } as const;
    assert.deepEqual(buildSignUpRequest(draft({ ...visitor, idType: "Passport" }))?.details, {
      validIdNumber: "123456789",
      idType: "Passport",
      institution: "Far Eastern University",
    });
    assert.deepEqual(buildSignUpRequest(draft(visitor))?.details, { validIdNumber: "123456789", institution: "Far Eastern University" });
  });

  it("sends nothing while the college or graduation year the details step needs is still missing", () => {
    for (const accountType of ["umak_student", "faculty", "ntp_employee", "alumni"] as const) {
      assert.equal(buildSignUpRequest(draft({ accountType })), undefined, accountType);
    }
  });

  it("is refused with the UMAK email message for Faculty and NTP / Employee with a non-UMAK address", () => {
    const faculty = buildSignUpRequest(draft({ accountType: "faculty", facultyNumber: "F123456789", college: "ION", email: "someone@gmail.com" }));
    const employee = buildSignUpRequest(draft({ accountType: "ntp_employee", employeeNumber: "E123456789", college: "CCIS", email: "someone@gmail.com" }));
    assert.deepEqual(refusals(faculty), [SIGN_UP_MESSAGES.umakEmailRequired]);
    assert.deepEqual(refusals(employee), [SIGN_UP_MESSAGES.umakEmailRequired]);
  });
});
