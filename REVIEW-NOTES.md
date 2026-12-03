# Review notes (for Security / Open Source Office)

## What was removed from the earlier history
- Raw page captures from a sandbox org (contained customer-derived names).
- Real org / customer names in test fixtures and comments (replaced with generic placeholders).
- An internal AI-gateway hostname (default now empty).
The earlier GitHub repo and Pages site were deleted. This copy has a single fresh commit (no prior history).

## Items the reviewers should decide on (left in on purpose)
1. Usage ping: sends an anonymous random install id + version + page type to a Firebase project owned by the author
   (personal Google account). Remove or repoint to an approved endpoint if required.
2. `ai-proxy.html` and install-page links still reference the author's former GitHub Pages address.
3. Author contact email on the install page.
4. Optional dev-only AI-assistant feature (user supplies their own key / gateway URL).

## Verification
Automated tests (100+ files) and the build gate pass on this tree. The tool is read-only; it never writes to a Salesforce org.
