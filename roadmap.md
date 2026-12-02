# Karacter Hub Build Roadmap

- [x] Review starter references, confirm the external Supabase connection, and record the user’s profile, conversation, and language choices.
- [x] Build the public home and `/auth` pages with Supabase Google/GitHub sign-in, then gate `/chat` and conversation URLs.
- [x] Add per-user profiles, conversations, and messages in external Supabase with owner-scoped access rules, default account ownership, and account-scoped thread cache keys.
- [x] Build the authenticated workspace shell with recent conversation navigation, language selection, profile details, and safe sign-out.
- [ ] Build the protected admin dashboard, account directory, language overview, audit view, and responsive navigation.
- [ ] Build thread URLs, persisted chat, task modes, OCR, and language controls for English, Nigerian Pidgin, Igbo, Yoruba, and Hausa.
- [ ] Use Lovable AI for Gemini chat/OCR and turn-based voice (record, transcribe, reply, speak) with supported audio models.
- [ ] Add Vercel deployment, security headers, robots/noindex, environment template, and external Supabase setup instructions.
- [ ] Verify routes and account-isolation behavior, add focused tests, review the security audit, and prepare the complete source structure.