# Kaarya AI task extraction

Place app and tests directly in your existing backend directory, beside pyproject.toml and .env. If an existing file has code, merge its contents before replacing it. The package excludes credentials, project configuration and virtual environments.

## Local setup

Run from backend in PowerShell with Python 3.12 and uv.

```powershell
uv add fastapi uvicorn "httpx[socks]" python-dotenv "pydantic>=2,<3"
uv run python -m unittest tests.test_tasks -v
uv run python -m uvicorn app.main:app --reload
```

Open [health](http://127.0.0.1:8000/health) to confirm that SARVAM_API_KEY is present. Restart after editing .env. A variable already set in PowerShell takes precedence.

Open the [local preview](http://127.0.0.1:8000/) and click **Extract tasks**. Only live extractions use Sarvam credits. Try fictional notices and verify each suggested deadline. The placement example should return the two uploads as prerequisites for submission. Try a second input with no date, such as “Send the updated resume.” Its deadline should be null.

## Code walkthrough

1. app/main.py mounts the task router, health endpoint and preview page.
2. app/config.py reads the server key and declares the model and endpoint.
3. app/api/tasks.py defines POST /api/tasks/extract and maps failures to HTTP responses.
4. app/schemas/task.py defines the request and response formats.
5. app/services/sarvam_service.py calls Sarvam 105B, checks quoted text and task dependencies, and picks the first available action. Reuse extract_plan for future Document AI output.
6. tests/test_tasks.py exercises the endpoint and planner with simulated responses.
7. app/static/index.html provides a local test page independent of React.

Inspect JSON in [Swagger UI](http://127.0.0.1:8000/docs). Each submission calls the model. The offline test command uses no API credits.

This is a local development service. There is no user authentication, data storage, scheduling or rate limiting. Keep the API key out of Git. Use Ctrl+C to stop the server.
