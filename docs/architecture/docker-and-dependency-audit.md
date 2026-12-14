# Docker and dependency audit workflow

## Scope

Docker is a reproducible local development and build environment. The application remains deployed through its existing Vercel/Nitro configuration. No production runtime, Vercel setting, Supabase service, or application dependency is changed by this configuration.

## Requirements

- Docker Engine with the Compose plugin.
- Node.js 22 is provided by the image.
- npm and the committed `package-lock.json` are authoritative.

## Local development

1. Copy `.env.example` to `.env` and provide only the local values required by the application.
2. Build and start the development container:

   ```sh
   docker compose build --pull
   docker compose up
   ```

3. Open http://localhost:5173.
4. Stop the container with `docker compose down`.

The Compose service binds the development server to loopback on the host. Environment files are excluded from the Docker build context; Compose supplies the local `.env` at runtime when present. Never put secrets in Docker build arguments, image layers, or committed files.

## Reproducible checks

Build the application in the same Node.js/npm environment:

```sh
docker build --target build -t karacter-hub-build .
```

The build target executes `npm ci` from the committed lockfile and then `npm run build`. It does not create a production container image because this repository currently configures Nitro's Vercel preset. Do not deploy this build image as a replacement for Vercel without separately designing and validating a Node server preset/runtime.

## Dependency audit

Run dependency and supply-chain scanners in isolated CI/container jobs. Keep audit output as reports; do not automatically upgrade or remove packages during discovery. Record scanner name/version, scan date, lockfile commit, advisory identifiers, severity, affected dependency path, and remediation recommendation.
