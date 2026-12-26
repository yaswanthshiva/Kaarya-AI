"""Run offline from backend with python -m unittest tests.test_tasks -v"""
import json
import unittest
from unittest.mock import patch, AsyncMock
import httpx
from fastapi.testclient import TestClient
from app.main import app
from app.services.sarvam_service import make_plan

SOURCE = "Get resume. Submit form by Friday."


def task(i=1, deps=None, deadline=None):
    title = "Get resume" if i == 1 else "Submit form"
    return dict(id=i, title=title, dependencies=deps or [], deadline_text=deadline, evidence=title)

def plan(*tasks):
    return make_plan(json.dumps({"tasks": tasks}), SOURCE)

class PlannerTests(unittest.TestCase):

    def test_empty(self):
        self.assertIsNone(plan().next_action)

    def test_missing_date(self):
        self.assertIsNone(plan(task()).tasks[0].deadline_text)

    def test_invented_date(self):
        with self.assertRaises(ValueError):
            plan(task(deadline="Saturday"))

    def test_unknown_id(self):
        with self.assertRaises(ValueError):
            plan(task(1,[9]))

    def test_duplicate_id(self):
        with self.assertRaises(ValueError):
            plan(task(),task())

    def test_cycle(self):
        with self.assertRaises(ValueError):
            plan(task(1,[2]),task(2,[1]))

    def test_first_ready(self):
        self.assertEqual(plan(task(2,[1],"Friday"),task()).next_action, "Get resume")

@patch("app.config.api_key",return_value="dummy-test-value")
class RouteTests(unittest.TestCase):
    def setUp(self):
        self.client=TestClient(app)
        self.endpoint="/api/tasks/extract"
        self.body={"text":SOURCE}
        p=patch("app.services.sarvam_service.httpx.AsyncClient")
        client = p.start().return_value.__aenter__.return_value
        self.send = client.post = AsyncMock()
        self.addCleanup(p.stop)

    def test_health_and_page(self,key):
        response=self.client.get("/health")
        self.assertEqual(response.json(),{"status":"ok","key_loaded":True})
        self.assertNotIn(key.return_value,response.text)
        self.assertIn("Extract tasks", self.client.get("/").text)
        self.assertEqual(self.client.get("/openapi.json").status_code,200)
        self.send.assert_not_called()

    def test_no_key(self,key):
        key.return_value=""
        self.assertEqual(self.client.post(self.endpoint,json=self.body).status_code,503)
        self.send.assert_not_called()

    def test_blank(self,key):
        self.assertEqual(self.client.post(self.endpoint,json={"text":" "}).status_code,422)
        self.send.assert_not_called()

    def test_success(self,key):
        raw=json.dumps({"tasks":[task(),task(2,[1],"Friday")]})
        self.send.return_value=httpx.Response(200,json={"choices":[{"message":{"content":raw}}]})
        out=self.client.post(self.endpoint,json=self.body)
        self.assertEqual(out.json()["next_action"],"Get resume")
        self.assertEqual(self.send.call_args.kwargs["json"]["model"],"sarvam-105b")

    def test_rejection(self,key):
        self.send.return_value=httpx.Response(401,text="private")
        out=self.client.post(self.endpoint,json=self.body)
        self.assertEqual(out.status_code,502)
        self.assertNotIn("private",out.text)

    def test_invalid_output(self,key):
        self.send.return_value=httpx.Response(200,json={"choices":[{"message":{"content":"oops"}}]})
        self.assertEqual(self.client.post(self.endpoint,json=self.body).status_code,502)

    def test_rate_limit(self,key):
        self.send.return_value=httpx.Response(429)
        self.assertEqual(self.client.post(self.endpoint,json=self.body).status_code,429)

    def test_timeout(self, key):
        self.send.side_effect = httpx.ReadTimeout("Timeout")
        self.assertEqual(self.client.post(self.endpoint, json=self.body).status_code, 504)

    def test_telugu(self, key):
        source = "రేపు రిపోర్ట్ పంపండి"
        data = {"tasks":[{"id":1, "title":"రిపోర్ట్ పంపండి", "evidence":source,
                         "deadline_text":"రేపు", "dependencies":[]}]}
        self.send.return_value = httpx.Response(200, json={
            "choices": [{"message": {"content": json.dumps(data)}}]
        })
        response = self.client.post(self.endpoint, json={"text": source})
        self.assertEqual(response.json()["tasks"][0]["deadline_text"], "రేపు")

    def test_placement(self, key):
        source = "Upload resume. Upload marksheet. Submit form by 28 December 2026 at 5 PM IST."
        tasks = [
            {"id":1, "title":"Upload resume", "evidence":"Upload resume", "deadline_text":None, "dependencies":[]},
            {"id":2, "title":"Upload marksheet", "evidence":"Upload marksheet", "deadline_text":None, "dependencies":[]},
            {"id":3, "title":"Submit form", "evidence":"Submit form", "deadline_text":"28 December 2026 at 5 PM IST", "dependencies":[1,2]},
        ]
        self.send.return_value = httpx.Response(200, json={
            "choices": [{"message": {"content": json.dumps({"tasks": tasks})}}]
        })
        result = self.client.post(self.endpoint, json={"text": source}).json()
        self.assertEqual(result["tasks"], tasks)
        self.assertEqual(result["next_action"], "Upload resume")
        self.assertTrue(result["needs_review"])
