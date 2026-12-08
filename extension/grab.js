// shared: pulls just the job (title, company, JD) out of a job page
window.__rcGrab = function () {
  const q = s => { for (const x of s.split("|")) { const e = document.querySelector(x.trim()); if (e && e.innerText && e.innerText.trim()) return e; } return null; };
  const t = e => (e && e.innerText ? e.innerText.trim().replace(/\s+\n/g, "\n") : "");
  const clean = x => x.replace(/[ \t]+\n/g, "\n").replace(/\n{2,}/g, "\n").trim();
  const h = location.hostname, out = { title: document.title, company: "", role: "", location: "", text: "", platform: "" };
  const sel = String(getSelection()).trim();
  const P = [["linkedin", "LinkedIn"], ["naukri", "Naukri"], ["internshala", "Internshala"], ["indeed", "Indeed"], ["wellfound", "Wellfound"], ["unstop", "Unstop"], ["instahyre", "Instahyre"], ["cutshort", "Cutshort"]].find(([k]) => h.includes(k));
  out.platform = P ? P[1] : "Company site";
  if (h.includes("linkedin.com")) {
    out.role = t(q(".job-details-jobs-unified-top-card__job-title | .jobs-unified-top-card__job-title | .t-24.t-bold"));
    out.company = t(q(".job-details-jobs-unified-top-card__company-name | .jobs-unified-top-card__company-name"));
    out.text = t(q("#job-details | .jobs-description__content | .jobs-box__html-content"));
    if (out.text.length < 80) { const b = document.body.innerText || "", i = b.indexOf("About the job"); if (i > -1) { let e = b.length; for (const m of ["About the company", "Job search faster with Premium"]) { const k = b.indexOf(m, i); if (k > -1 && k < e) e = k; } out.text = b.slice(i, Math.min(e, i + 9000)); } }
  } else if (h.includes("internshala.com")) {
    out.role = t(q(".profile_on_detail_page | .heading_4_5.profile | h1"));
    out.company = t(q(".company_and_premium a | .company_name | .heading_6.company_name"));
    out.location = t(q("#location_names | .location_link"));
    out.text = t(q(".internship_details | .detail_view | .individual_internship_details"));
  } else if (h.includes("naukri.com")) {
    out.role = t(q("h1[class*=jd-header-title] | h1"));
    out.company = t(q("[class*=jd-header-comp-name] a | [class*=jd-header-comp-name]"));
    out.text = t(q("[class*=job-desc] | section[class*=job-desc]"));
  } else {
    out.role = t(q("h1 | .posting-headline h2 | [data-automation-id=jobPostingHeader]"));
    out.company = (document.querySelector('meta[property="og:site_name"]') || {}).content || "";
    out.text = t(q("#content | .posting-page | [data-automation-id=jobPostingDescription] | .job__description | main | article"));
  }
  if (sel.length > 80) out.text = sel;
  if (!out.text) out.text = document.body.innerText || "";
  out.text = clean(out.text).slice(0, 12000);
  out.role = out.role.slice(0, 160); out.company = out.company.replace(/\s+/g, " ").slice(0, 120);
  return out;
};
