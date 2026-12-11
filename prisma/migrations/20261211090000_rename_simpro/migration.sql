-- Nama aplikasi berganti dari "Reminder System" menjadi "SIMPRO" pada template email yang tersimpan
UPDATE "EmailTemplate" SET
  "subject"    = REPLACE(REPLACE("subject", '[Reminder System]', '[SIMPRO]'), 'Reminder System', 'SIMPRO'),
  "systemName" = REPLACE("systemName", 'Reminder System', 'SIMPRO'),
  "buttonText" = REPLACE("buttonText", 'Reminder System', 'SIMPRO'),
  "footerText" = REPLACE("footerText", 'Reminder System', 'SIMPRO'),
  "bodyHtml"   = REPLACE("bodyHtml", 'Reminder System', 'SIMPRO');
