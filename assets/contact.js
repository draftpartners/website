(() => {
  const form = document.querySelector('[data-contact-form]');
  if (!form) return;
  const status = form.querySelector('[data-form-status]');
  const de = document.documentElement.lang === 'de';
  const TXT = de
    ? { required: 'Bitte füllen Sie die Pflichtfelder aus.', company: 'Unternehmen', email: 'E-Mail', fallback: 'Falls Ihr E-Mail-Programm sich nicht geöffnet hat, schreiben Sie an support@draftpartners.at.', copy: 'Kopieren', copied: 'Kopiert', failed: 'Kopieren fehlgeschlagen' }
    : { required: 'Please fill in the required fields.', company: 'Company', email: 'Email', fallback: 'If your email app did not open, write to support@draftpartners.at.', copy: 'Copy', copied: 'Copied', failed: 'Copy failed' };
  const SUBJECTS = de
    ? { customer: 'Anfrage: Demand Chain Analyzer', partner: 'Partneranfrage', support: 'Supportanfrage', other: 'Anfrage' }
    : { customer: 'Enquiry: Demand Chain Analyzer', partner: 'Partner enquiry', support: 'Support request', other: 'Enquiry' };

  // ?topic=partner preselects the intent
  const preset = new URLSearchParams(location.search).get('topic');
  const radio = preset && form.querySelector(`input[name="topic"][value="${CSS.escape(preset)}"]`);
  if (radio) radio.checked = true;

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!form.checkValidity()) {
      form.reportValidity();
      status.textContent = TXT.required;
      return;
    }
    const d = new FormData(form);
    const subject = SUBJECTS[d.get('topic')] || SUBJECTS.other;
    const lines = [
      `${d.get('message')}`,
      '',
      `Name: ${d.get('name')}`,
      `${TXT.email}: ${d.get('email')}`,
      d.get('company') ? `${TXT.company}: ${d.get('company')}` : '',
    ].filter((l, i, a) => l !== '' || i < 2 || a[i - 1] !== '');
    location.href = `mailto:support@draftpartners.at?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(lines.join('\n'))}`;
    status.textContent = TXT.fallback;
  });

  document.querySelectorAll('[data-copy]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(btn.dataset.copy);
        btn.textContent = TXT.copied;
        setTimeout(() => { btn.textContent = TXT.copy; }, 2000);
      } catch {
        btn.textContent = TXT.failed;
      }
    });
  });
})();
