# Karacter Hub Build Roadmap

- [x] Review starter references, confirm the external Supabase connection, and record the user’s profile, conversation, and language choices.
- [ ] Build the public home and `/auth` pages with Supabase Google/GitHub sign-in, then gate `/chat` and conversation URLs.
- [ ] Add per-user profiles, conversations, and messages in external Supabase with owner-scoped access rules; direct schema changes are blocked, so provide an unapplied SQL setup script.
- [ ] Build thread URLs, persisted chat, task modes, OCR, and language controls for English, Nigerian Pidgin, Igbo, Yoruba, and Hausa.
- [ ] Use Lovable AI for Gemini chat/OCR and turn-based voice (record, transcribe, reply, speak) with supported audio models.
- [ ] Add Vercel deployment, security headers, robots/noindex, environment template, and external Supabase setup instructions.
- [ ] Verify routes and flows, add focused tests, review the security audit, and prepare the complete source structure.