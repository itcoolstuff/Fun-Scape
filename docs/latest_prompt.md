Fun-Scape — Complete 3D Tour Repair & Security Audit Prompt

Mission

Perform a comprehensive technical investigation, repair, and security audit of the public GitHub repository:

https://github.com/itcoolstuff/Fun-Scape

The primary objective is to make the WJY 3D virtual tour fully functional, reliable, responsive, and production-ready while protecting the repository, application, users, and all credentials.

Do not perform superficial fixes. Inspect the actual source code, understand the existing architecture, identify root causes, and implement proper solutions.

---

PHASE 1 — Repository Inspection

Before modifying anything:

1. Inspect the complete repository structure.
2. Identify the framework, dependencies, build system, and application architecture.
3. Locate all 3D tour-related files and components, especially:
   - "TourViewport3D.tsx"
   - "tourProps.ts"
   - "tourMaterials.ts"
   - "BarcodeTourStudio.tsx"
4. Locate all related hooks, utilities, assets, shaders, textures, video handlers, and scene-management components.
5. Inspect "package.json", Vite configuration, TypeScript configuration, Firebase configuration, and environment-variable handling.
6. Inspect recent commits and relevant Git history.
7. Identify existing features and understand how the 3D tour connects to the rest of the application.

Do not remove existing features simply because they are difficult to maintain.

Preserve the existing application architecture wherever practical.

PHASE 2 — WJY 3D TOUR: ROOT-CAUSE INVESTIGATION AND REPAIR

Investigate and fix the following known or suspected problems.

A. WebGL initialization and context management

- Investigate the temporary WebGL2 context probe.
- Remove unnecessary artificial context-loss operations.
- Prevent excessive WebGL context creation.
- Account for React StrictMode mounting and cleanup behavior.
- Wrap renderer initialization in proper error handling.
- Detect WebGL availability before initializing Three.js.
- Handle WebGL context loss and restoration.
- Provide a graceful fallback when WebGL is unavailable.
- Ensure renderer resources are properly disposed of.
- Avoid creating multiple renderers for the same viewport.

B. 360-degree panorama rendering

- Investigate the panorama sphere and its materials.
- Fix blank white or black screens.
- Ensure textures load correctly.
- Add image loading, decoding, and error handling.
- Handle CORS errors properly.
- Prevent stale asynchronous requests from updating the wrong scene.
- Clear disposed textures from materials before replacing them.
- Ensure scene switching works consistently.
- Provide meaningful loading and failure states.

C. Scene management

- Investigate competing React effects that initialize scene loading.
- Prevent duplicate scene-loading requests.
- Prevent race conditions when switching scenes quickly.
- Ensure the correct active scene is displayed.
- Preserve the camera position and orientation appropriately.
- Ensure scene transitions do not leave the viewer frozen.
- Handle missing or invalid scene data gracefully.

D. Viewport responsiveness

- Implement ResizeObserver.
- Handle initial container dimensions of zero.
- Update camera aspect ratio and renderer dimensions correctly.
- Support mobile, tablet, and desktop screens.
- Prevent distorted panoramas and misaligned hotspots.
- Avoid unnecessary renderer resizing and rendering overhead.

E. Interactive hotspots

- Verify hotspot positioning using yaw and pitch coordinates.
- Fix raycasting and click detection.
- Ensure hotspot labels remain correctly positioned.
- Verify portal navigation between scenes.
- Verify event and reservation hotspots.
- Prevent invisible collision objects from blocking unrelated interactions.
- Ensure hotspots remain responsive on touch devices.

F. 360-degree video support

- Correct video CORS configuration order.
- Handle video loading, playback, and decoding errors.
- Correctly initialize VideoTexture.
- Handle browser autoplay restrictions.
- Add appropriate play/pause behavior.
- Prevent black video screens.
- Clean up video elements and GPU resources.
- Support local uploaded video previews and published video URLs.

G. Uploaded barcode media

Investigate "BarcodeTourStudio.tsx" and its publishing workflow.

Fix the issue where uploaded photos or videos may be replaced by built-in preset media during publishing.

Requirements:

- Preserve uploaded media references.
- Ensure uploads are stored persistently.
- Use Firebase Storage or the project's existing storage architecture where appropriate.
- Save the correct media URL in the published scene.
- Preserve the selected media type.
- Validate file formats and file sizes.
- Handle upload failures.
- Provide upload progress and error messages.
- Ensure published tours remain accessible after browser refresh.
- Do not depend on temporary "blob:" URLs for permanent published content.

PHASE 3 — COMPLETE SECURITY AUDIT

This is a public repository. Treat every committed file and historical commit as potentially publicly accessible.

A. Secret detection

Scan the current source tree and complete Git history for:

- Google Maps API keys.
- Gemini API keys.
- Firebase service-account credentials.
- Firebase private keys.
- Database passwords.
- Database connection strings.
- OAuth client secrets.
- Access tokens.
- Refresh tokens.
- GitHub personal access tokens.
- Private SSH keys.
- JWT signing secrets.
- SMTP credentials.
- Third-party API credentials.
- Hardcoded passwords.
- Other sensitive environment variables.

Inspect ".env", ".env.local", ".env.production", configuration files, documentation, deployment files, and historical commits.

Never print actual discovered secret values in reports, logs, or generated documentation.

B. Credential protection

- Ensure sensitive credentials are never exposed in client-side source code.
- Use environment variables and secure deployment secrets.
- Separate public configuration from private credentials.
- Keep ".env" and other sensitive files excluded from Git.
- Maintain a safe ".env.example" containing placeholders only.
- Verify that frontend variables such as "VITE_*" are treated as public because they are bundled into browser-accessible code.
- Move privileged API operations to trusted server-side environments.
- Apply API restrictions and quotas where supported.

Important: Firebase client configuration is not automatically a private secret. Security must also rely on correct Firebase Authentication, Security Rules, and API restrictions.

C. Git history cleanup

If real credentials are found:

1. Identify the affected files and commits.
2. Determine which credentials require immediate rotation.
3. Explain how to revoke or rotate each affected credential.
4. Identify whether Git history rewriting is necessary.
5. Prepare a safe history-cleanup procedure.
6. Explain the implications for collaborators and existing clones.

Do not rewrite Git history, delete repository files, revoke credentials, or force-push without explicit authorization.

Removing a secret from the current source tree does not make a previously committed credential safe.

D. Firebase security

Inspect:

- Firestore Security Rules.
- Firebase Storage Security Rules.
- Authentication configuration.
- Public database access.
- User-role permissions.
- Administrative operations.
- Data ownership validation.
- Unauthorized data modification.
- Public upload permissions.

Verify that users cannot access or modify another user's private data or privileged resources.

Never make Firebase rules publicly writable just to make an application feature work.

PHASE 4 — APPLICATION SECURITY

Inspect the application for:

- Broken authentication and authorization.
- Insecure direct object references.
- Unsafe file uploads.
- Cross-site scripting.
- Injection vulnerabilities.
- Exposed administrative functionality.
- Unsafe URL handling.
- Insecure database queries.
- Excessive public API permissions.
- Missing input validation.
- Insecure error handling.
- Dependency vulnerabilities.

Preserve legitimate public-facing functionality while protecting private resources.

PHASE 5 — PERFORMANCE AND COMPATIBILITY

Verify:

- Three.js rendering performance.
- GPU memory management.
- Texture memory usage.
- Proper cleanup of geometries, materials, textures, and video resources.
- Animation-loop lifecycle.
- Mobile browser compatibility.
- Touch interaction.
- Low-memory device behavior.
- Network failure handling.
- Loading performance.
- Production build compatibility.

Avoid unnecessary rendering loops and memory leaks.

PHASE 6 — TESTING

After implementing fixes:

1. Run TypeScript checks.
2. Run ESLint if configured.
3. Run the project's existing tests.
4. Run the production build.
5. Add regression tests for repaired behavior where practical.
6. Test WebGL initialization and failure handling.
7. Test panorama loading.
8. Test scene switching.
9. Test hotspot interaction.
10. Test uploaded images.
11. Test uploaded videos.
12. Test responsive layouts.
13. Test Firebase access restrictions.
14. Verify that no actual credentials are introduced into the new code.

Do not claim a feature works unless it has actually been tested.

If browser-based testing or a real WebGL environment is unavailable, clearly identify what remains unverified.

PHASE 7 — DOCUMENTATION

Create or update:

"docs/latest answer.md"

Document:

- The original problems discovered.
- The actual root causes.
- Files inspected.
- Files modified.
- Security findings.
- Credentials requiring rotation, without revealing their values.
- Fixes implemented.
- Tests executed.
- Build results.
- Remaining limitations.
- Any manual actions required from the repository owner.

Also maintain:

"docs/latest_prompt.md"

Keep this file as the record of the current comprehensive task prompt.

Do not overwrite useful existing documentation.

PHASE 8 — GIT AND CHANGE MANAGEMENT

Use a separate branch for repairs, for example:

"fix/wjy-3d-tour-and-security"

Requirements:

- Do not push directly to the main branch.
- Do not delete existing functionality.
- Do not overwrite unrelated user work.
- Keep changes focused and reviewable.
- Do not commit credentials, temporary files, build artifacts, or local environment files.
- Use descriptive commit messages.
- Report the branch name and commit hashes.
- Do not merge without authorization.

FINAL ACCEPTANCE CRITERIA

The work is complete only when:

1. The WJY 3D tour initializes reliably.
2. Panorama images render correctly.
3. Scene switching works.
4. Hotspots work on desktop and mobile.
5. Video scenes work within browser restrictions.
6. Uploaded media persists after publishing and refreshing.
7. Renderer and GPU resources are cleaned up correctly.
8. Responsive layouts work.
9. Firebase access is properly protected.
10. No newly introduced secrets are committed.
11. Production build succeeds.
12. Relevant tests pass.
13. Security findings and unresolved risks are documented.

IMPORTANT OPERATING INSTRUCTIONS

- Be thorough and evidence-driven.
- Inspect actual source code rather than relying on previous summaries or documentation alone.
- Do not invent test results.
- Do not silently skip failed checks.
- Do not expose credentials in your response.
- Do not change unrelated functionality.
- Do not perform destructive Git operations.
- Do not rotate credentials or change external service settings without authorization.
- If a necessary action requires the owner's approval, explain exactly what is needed.
- Prioritize data security and application stability over quick cosmetic fixes.

Final deliverable: A repaired WJY 3D tour, a properly secured Fun-Scape application, a documented security audit, and a clear list of verified results and remaining actions.

Begin with repository inspection and root-cause analysis before making changes.
