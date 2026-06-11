import { useState, useRef, useEffect } from "react";
import "bootstrap/dist/css/bootstrap.min.css";
import "./StudentForm.css";
import { supabase } from "./supabaseClient"; // ← NEW

/* ─────────────────────────────────────────
   Constants (defined outside component — never recreated)
───────────────────────────────────────── */
const INIT = {
  studentName: "", email: "", fatherPhone: "", motherPhone: "",
  street: "", city: "", state: "", pin: "", aadhaar: "", siblings: "",
};

const RULES = {
  studentName: (v) => v.trim().length < 2 ? "Student name is required (min 2 chars)." : "",
  email:       (v) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) ? "Enter a valid email address." : "",
  fatherPhone: (v) => !/^\d{10}$/.test(v) ? "Father's phone must be exactly 10 digits." : "",
  motherPhone: (v) => !/^\d{10}$/.test(v) ? "Mother's phone must be exactly 10 digits." : "",
  street:      (v) => v.trim().length < 3 ? "Street / area is required." : "",
  city:        (v) => v.trim().length < 2 ? "City is required." : "",
  state:       (v) => v.trim().length < 2 ? "State is required." : "",
  pin:         (v) => !/^\d{6}$/.test(v)  ? "PIN code must be exactly 6 digits." : "",
  aadhaar:     (v) => v.replace(/\s/g, "").length !== 12 ? "Aadhaar must be exactly 12 digits." : "",
};

function sanitize(name, value) {
  if (name === "fatherPhone" || name === "motherPhone")
    return value.replace(/\D/g, "").slice(0, 10);
  if (name === "aadhaar") {
    const d = value.replace(/\D/g, "").slice(0, 12);
    return d.replace(/(\d{4})(?=\d)/g, "$1 ");
  }
  if (name === "pin")
    return value.replace(/\D/g, "").slice(0, 6);
  return value;
}

function validateAll(data) {
  const e = {};
  Object.entries(RULES).forEach(([k, fn]) => {
    const msg = fn(data[k] ?? "");
    if (msg) e[k] = msg;
  });
  return e;
}

/* ─────────────────────────────────────────
   Field component
───────────────────────────────────────── */
function Field({ name, label, required = true, type = "text", placeholder,
                 value, touched, error, onChange, onBlur }) {
  const hasError = touched && !!error;
  const isOk     = touched && !error;
  return (
    <div className="field-group">
      <label className="form-label" htmlFor={`sf-${name}`}>
        {label}{required && <span className="req"> *</span>}
      </label>
      <div className="input-wrap">
        <input
          id={`sf-${name}`}
          type={type}
          name={name}
          autoComplete="off"
          className={`form-control premium-input${hasError ? " is-error" : isOk ? " is-ok" : ""}`}
          placeholder={placeholder}
          value={value}
          onChange={onChange}
          onBlur={onBlur}
        />
        {isOk    && <span className="input-icon-status ok-tick"  aria-hidden="true">✓</span>}
        {hasError && <span className="input-icon-status err-icon" aria-hidden="true">!</span>}
      </div>
      {hasError && <span className="err-msg" role="alert">{error}</span>}
    </div>
  );
}

/* ─────────────────────────────────────────
   CAPTCHA helpers
───────────────────────────────────────── */
const OPS = ["+", "-", "×"];
function rand(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }
function newCaptcha() {
  const op = OPS[Math.floor(Math.random() * OPS.length)];
  let a, b, answer;
  if (op === "+") {
    a = rand(0, 10); b = rand(0, 10 - a); answer = a + b;
  } else if (op === "-") {
    a = rand(0, 10); b = rand(0, a); answer = a - b;
  } else {
    a = rand(1, 5); b = rand(0, Math.floor(10 / a)); answer = a * b;
  }
  return { q: `${a} ${op} ${b} = ?`, answer };
}

/* ─────────────────────────────────────────
   Main component
───────────────────────────────────────── */
export default function StudentForm() {
  const formRef = useRef(INIT);
  const [formData,  _setFormData]  = useState(INIT);
  const [errors,     setErrors]    = useState({});
  const [touched,    setTouched]   = useState({});
  const [submitted,  setSubmitted] = useState(false);

  /* ── NEW: submission state ── */
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError,  setSubmitError]  = useState("");

  /* captcha */
  const [captcha,      setCaptcha]      = useState(() => newCaptcha());
  const [captchaInput, setCaptchaInput] = useState("");
  const [captchaError, setCaptchaError] = useState("");
  const [captchaOk,    setCaptchaOk]    = useState(false);

  const setFormData = (next) => { formRef.current = next; _setFormData(next); };

  useEffect(() => {
    if (captchaInput.trim() === "") { setCaptchaError(""); setCaptchaOk(false); return; }
    const val = parseInt(captchaInput, 10);
    if (isNaN(val)) { setCaptchaError("Please enter a number."); setCaptchaOk(false); return; }
    if (val === captcha.answer) { setCaptchaError(""); setCaptchaOk(true); }
    else { setCaptchaError("Incorrect answer — try again."); setCaptchaOk(false); }
  }, [captchaInput, captcha]);

  const refreshCaptcha = () => {
    setCaptcha(newCaptcha()); setCaptchaInput(""); setCaptchaError(""); setCaptchaOk(false);
  };

  const handleChange = (e) => {
    const { name } = e.target;
    const value    = sanitize(name, e.target.value);
    const next     = { ...formRef.current, [name]: value };
    setFormData(next);
    if (touched[name]) {
      const msg = RULES[name] ? RULES[name](value) : "";
      setErrors((prev) => ({ ...prev, [name]: msg }));
    }
  };

  const handleBlur = (e) => {
    const { name } = e.target;
    const value = formRef.current[name] ?? "";
    const msg   = RULES[name] ? RULES[name](value) : "";
    setTouched((prev) => ({ ...prev, [name]: true }));
    setErrors( (prev) => ({ ...prev, [name]: msg  }));
  };

  /* ── UPDATED: handleSubmit now saves to Supabase ── */
  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError("");

    const allTouched = Object.keys(RULES).reduce((a, k) => ({ ...a, [k]: true }), {});
    setTouched(allTouched);
    const errs = validateAll(formRef.current);
    setErrors(errs);

    if (!captchaOk) {
      setCaptchaError(captchaInput.trim() === "" ? "Please solve the CAPTCHA." : "Incorrect answer — try again.");
      return;
    }
    if (Object.keys(errs).length > 0) return;

    setIsSubmitting(true);
    try {
      const { error } = await supabase
        .from("student_enrollments")
        .insert([
          {
            student_name:  formRef.current.studentName.trim(),
            email:         formRef.current.email.trim(),
            father_phone:  formRef.current.fatherPhone,
            mother_phone:  formRef.current.motherPhone,
            street:        formRef.current.street.trim(),
            city:          formRef.current.city.trim(),
            state:         formRef.current.state.trim(),
            pin:           formRef.current.pin,
            aadhaar:       formRef.current.aadhaar.replace(/\s/g, ""), // store without spaces
            siblings:      formRef.current.siblings || null,
          },
        ]);

      if (error) throw error;

      setSubmitted(true);
    } catch (err) {
      console.error("Supabase insert error:", err);
      setSubmitError(
        err?.message?.includes("duplicate")
          ? "A record with this email already exists."
          : "Submission failed — please try again. If the problem persists, contact support."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReset = () => {
    setFormData(INIT); setErrors({}); setTouched({});
    setSubmitted(false); setSubmitError(""); refreshCaptcha();
  };

  /* ── success screen ── */
  if (submitted) {
    return (
      <div className="student-form-wrapper">
        <div className="sf-container">
          <div className="student-form-card text-center py-5">
            <div className="success-icon mx-auto mb-3">✓</div>
            <h2 className="form-title">Enrollment Submitted!</h2>
            <p className="form-subtitle mt-2">Student data has been recorded successfully.</p>
            <button className="btn submit-btn mt-4" style={{ width: 200 }} onClick={handleReset}>
              + New Entry
            </button>
          </div>
        </div>
      </div>
    );
  }

  const fp = (name) => ({
    name, value: formData[name],
    touched: touched[name], error: errors[name],
    onChange: handleChange, onBlur: handleBlur,
  });

  /* ── form ── */
  return (
    <div className="student-form-wrapper">
      <div className="sf-container">
        <div className="student-form-card">

          <div className="logo-wrapper">
            <img src="/logo.png" alt="School Logo" className="school-logo" />
          </div>

          <div className="text-center mb-4">
            <h2 className="form-title">Student Information Form</h2>
            <p className="form-subtitle">
              Fill in all details carefully. Fields marked <span className="req">*</span> are required.
            </p>
          </div>

          <form onSubmit={handleSubmit} noValidate autoComplete="off">

            {/* ── Personal Details ── */}
            <div className="section-label">Personal Details</div>

            <Field label="Student Name" placeholder="Enter full name" {...fp("studentName")} />

            <div className="row g-3">
              <div className="col-md-7">
                <Field label="Email Address" type="email" placeholder="student@school.edu" {...fp("email")} />
              </div>
              <div className="col-md-5">
                <Field label="Aadhaar Number" placeholder="XXXX XXXX XXXX" {...fp("aadhaar")} />
              </div>
            </div>

            {/* ── Parent Contact ── */}
            <div className="section-label mt-2">Parent Contact</div>

            <div className="row g-3">
              <div className="col-md-6">
                <Field label="Father's Phone" placeholder="10-digit mobile" {...fp("fatherPhone")} />
              </div>
              <div className="col-md-6">
                <Field label="Mother's Phone" placeholder="10-digit mobile" {...fp("motherPhone")} />
              </div>
            </div>

            {/* ── Address ── */}
            <div className="section-label mt-2">Residential Address</div>

            <Field label="Street / Area" placeholder="House no., street, locality" {...fp("street")} />

            <div className="row g-3">
              <div className="col-md-5">
                <Field label="City"     placeholder="City"   {...fp("city")} />
              </div>
              <div className="col-md-4">
                <Field label="State"    placeholder="State"  {...fp("state")} />
              </div>
              <div className="col-md-3">
                <Field label="PIN Code" placeholder="000000" {...fp("pin")} />
              </div>
            </div>

            {/* ── Siblings ── */}
            <div className="section-label mt-2">
              Additional Info <span className="optional-tag">optional</span>
            </div>

            <div className="field-group">
              <label className="form-label">Any siblings studying here?</label>
              <div className="siblings-buttons">
                <button
                  type="button"
                  className={`sibling-btn${formData.siblings === "Yes" ? " sib-yes-active" : ""}`}
                  onClick={() => setFormData({ ...formRef.current, siblings: formData.siblings === "Yes" ? "" : "Yes" })}
                >✓ Yes</button>
                <button
                  type="button"
                  className={`sibling-btn${formData.siblings === "No" ? " sib-no-active" : ""}`}
                  onClick={() => setFormData({ ...formRef.current, siblings: formData.siblings === "No" ? "" : "No" })}
                >✗ No</button>
              </div>
            </div>

            {/* ── CAPTCHA ── */}
            <div className="section-label mt-2">Security Verification</div>

            <div className="captcha-box">
              <div className="captcha-top">
                <div className="captcha-question-wrap">
                  <span className="captcha-label">Solve to verify you're human <span className="req">*</span></span>
                  <div className="captcha-eq">
                    <span className="captcha-math">{captcha.q}</span>
                    <button type="button" className="captcha-refresh" onClick={refreshCaptcha} title="New question">↻</button>
                  </div>
                </div>
                <div className="captcha-input-wrap">
                  <input
                    type="text"
                    inputMode="numeric"
                    className={`form-control premium-input captcha-input${captchaError ? " is-error" : captchaOk ? " is-ok" : ""}`}
                    placeholder="Answer"
                    value={captchaInput}
                    onChange={(e) => setCaptchaInput(e.target.value.replace(/\D/g, "").slice(0, 4))}
                    maxLength={4}
                  />
                  {captchaOk    && <span className="input-icon-status ok-tick"  aria-hidden="true">✓</span>}
                  {captchaError && <span className="input-icon-status err-icon" aria-hidden="true">!</span>}
                </div>
              </div>
              {captchaError && <span className="err-msg" role="alert">{captchaError}</span>}
              {captchaOk    && <span className="captcha-ok-msg">Verified — you're human ✓</span>}
            </div>

            {/* ── Global submit error ── */}
            {submitError && (
              <div className="err-msg mt-2" role="alert" style={{ fontSize: "0.9rem" }}>
                ⚠ {submitError}
              </div>
            )}

            {/* ── Submit ── */}
            <button
              type="submit"
              className="btn submit-btn w-100 mt-3"
              disabled={isSubmitting}
            >
              {isSubmitting ? "Submitting…" : "Submit Application"}
            </button>

          </form>
        </div>
      </div>
    </div>
  );
}