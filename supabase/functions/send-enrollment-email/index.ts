import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const RESEND_API_KEY = Deno.env.get("re_T8N2mpVJ_5wX8UYQY1UFzyuGDHGPciaNj")!;
const ADMIN_EMAIL    = Deno.env.get("madhupoter4@gmail.com")!;     // ← reads from secrets

async function sendEmail(to: string, subject: string, html: string) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: "School Enrollment <onboarding@resend.dev>",
      to,
      subject,
      html,
    }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Resend error: ${err}`);
  }
}

serve(async (req) => {
  try {
    const { record } = await req.json(); // Supabase sends { record, old_record, type }

    const {
      student_name,
      email,
      father_phone,
      mother_phone,
      street,
      city,
      state,
      pin,
      aadhaar,
      siblings,
      submitted_at,
    } = record;

    const formattedDate = new Date(submitted_at).toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      dateStyle: "medium",
      timeStyle: "short",
    });

    /* ── Email to USER ── */
    const userHtml = `
      <div style="font-family:sans-serif;max-width:540px;margin:auto;padding:32px;border:1px solid #e5e7eb;border-radius:12px">
        <h2 style="color:#1d4ed8;margin-bottom:4px">Enrollment Received ✓</h2>
        <p style="color:#6b7280;margin-top:0">Thank you for submitting the enrollment form.</p>
        <hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0"/>
        <p>Dear <strong>${student_name}</strong>,</p>
        <p>We have successfully received your enrollment details. Our team will review the information and get in touch with you shortly.</p>
        <table style="width:100%;border-collapse:collapse;margin-top:16px;font-size:14px">
          <tr style="background:#f9fafb">
            <td style="padding:8px 12px;font-weight:600;color:#374151;width:40%">Name</td>
            <td style="padding:8px 12px;color:#111827">${student_name}</td>
          </tr>
          <tr>
            <td style="padding:8px 12px;font-weight:600;color:#374151">Email</td>
            <td style="padding:8px 12px;color:#111827">${email}</td>
          </tr>
          <tr style="background:#f9fafb">
            <td style="padding:8px 12px;font-weight:600;color:#374151">City</td>
            <td style="padding:8px 12px;color:#111827">${city}, ${state} - ${pin}</td>
          </tr>
          <tr>
            <td style="padding:8px 12px;font-weight:600;color:#374151">Submitted On</td>
            <td style="padding:8px 12px;color:#111827">${formattedDate} IST</td>
          </tr>
        </table>
        <p style="margin-top:24px;font-size:13px;color:#9ca3af">If you did not submit this form, please ignore this email.</p>
      </div>
    `;

    /* ── Email to ADMIN ── */
    const adminHtml = `
      <div style="font-family:sans-serif;max-width:600px;margin:auto;padding:32px;border:1px solid #e5e7eb;border-radius:12px">
        <h2 style="color:#1d4ed8;margin-bottom:4px">New Student Enrollment 🎓</h2>
        <p style="color:#6b7280;margin-top:0">Submitted on ${formattedDate} IST</p>
        <hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0"/>
        <table style="width:100%;border-collapse:collapse;font-size:14px">
          <tr style="background:#f9fafb">
            <td style="padding:8px 12px;font-weight:600;color:#374151;width:38%">Student Name</td>
            <td style="padding:8px 12px;color:#111827">${student_name}</td>
          </tr>
          <tr>
            <td style="padding:8px 12px;font-weight:600;color:#374151">Email</td>
            <td style="padding:8px 12px;color:#111827">${email}</td>
          </tr>
          <tr style="background:#f9fafb">
            <td style="padding:8px 12px;font-weight:600;color:#374151">Father's Phone</td>
            <td style="padding:8px 12px;color:#111827">${father_phone}</td>
          </tr>
          <tr>
            <td style="padding:8px 12px;font-weight:600;color:#374151">Mother's Phone</td>
            <td style="padding:8px 12px;color:#111827">${mother_phone}</td>
          </tr>
          <tr style="background:#f9fafb">
            <td style="padding:8px 12px;font-weight:600;color:#374151">Address</td>
            <td style="padding:8px 12px;color:#111827">${street}, ${city}, ${state} - ${pin}</td>
          </tr>
          <tr>
            <td style="padding:8px 12px;font-weight:600;color:#374151">Aadhaar</td>
            <td style="padding:8px 12px;color:#111827">${aadhaar.replace(/(\d{4})(\d{4})(\d{4})/, "$1 $2 $3")}</td>
          </tr>
          <tr style="background:#f9fafb">
            <td style="padding:8px 12px;font-weight:600;color:#374151">Siblings</td>
            <td style="padding:8px 12px;color:#111827">${siblings ?? "Not specified"}</td>
          </tr>
        </table>
      </div>
    `;

    // Send both emails in parallel
    await Promise.all([
      sendEmail(email,       "Your Enrollment Has Been Received", userHtml),
      sendEmail(ADMIN_EMAIL, `New Enrollment: ${student_name}`,   adminHtml),
    ]);

    return new Response(JSON.stringify({ success: true }), {
      headers: { "Content-Type": "application/json" },
    });

  } catch (err) {
    console.error(err);
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
});