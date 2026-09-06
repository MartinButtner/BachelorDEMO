"""Integration checks against the running API. Uses generated audio; no patient data."""
import io
import json
import unittest
import urllib.error
import urllib.request
import wave

BASE_URL = "http://localhost:8091/api/transcriptions"


def call(body=None, headers=None, method="POST"):
    request = urllib.request.Request(BASE_URL, data=body, headers=headers or {}, method=method)
    try:
        response = urllib.request.urlopen(request, timeout=300)
    except urllib.error.HTTPError as error:
        response = error
    with response:
        return response.status, response.headers, response.read()


def upload(data, filename="example.wav", field="file"):
    boundary = "memo-smoke-test-boundary"
    body = (
        f'--{boundary}\r\nContent-Disposition: form-data; name="{field}"; '
        f'filename="{filename}"\r\nContent-Type: application/octet-stream\r\n\r\n'
    ).encode() + data + f"\r\n--{boundary}--\r\n".encode()
    return call(body, {"Content-Type": f"multipart/form-data; boundary={boundary}"})


class ApiSmokeTests(unittest.TestCase):
    def assert_problem(self, response, expected):
        status, headers, body = response
        self.assertEqual(status, expected, body)
        self.assertIn("application/problem+json", headers.get("Content-Type", ""))
        problem = json.loads(body)
        self.assertEqual(problem["status"], expected)
        self.assertTrue(problem["title"])

    def test_silent_wav_is_rejected(self):
        buffer = io.BytesIO()
        with wave.open(buffer, "wb") as audio:
            audio.setnchannels(1)
            audio.setsampwidth(2)
            audio.setframerate(16000)
            audio.writeframes(b"\0\0" * 1600)
        self.assert_problem(upload(buffer.getvalue()), 422)

    def test_invalid_audio_contents(self):
        self.assert_problem(upload(b"not an audio file"), 422)

    def test_audio_over_two_minutes_is_rejected(self):
        buffer = io.BytesIO()
        with wave.open(buffer, "wb") as audio:
            audio.setnchannels(1)
            audio.setsampwidth(2)
            audio.setframerate(16000)
            audio.writeframes(b"\0\0" * (121 * 16000))
        self.assert_problem(upload(buffer.getvalue()), 422)

    def test_empty_file(self):
        self.assert_problem(upload(b""), 400)

    def test_missing_file_field(self):
        self.assert_problem(upload(b"example", field="wrong"), 400)

    def test_unsupported_extension(self):
        self.assert_problem(upload(b"example", filename="example.txt"), 415)

    def test_wrong_content_type(self):
        self.assert_problem(call(b"{}", {"Content-Type": "application/json"}), 415)

    def test_oversized_file(self):
        self.assert_problem(upload(b"0" * (10 * 1024 * 1024 + 1)), 413)

    def test_cors_allows_frontend(self):
        status, headers, _ = call(headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "POST",
        }, method="OPTIONS")
        self.assertEqual(status, 204)
        self.assertEqual(headers.get("Access-Control-Allow-Origin"), "http://localhost:5173")

    def test_cors_rejects_other_origin(self):
        _, headers, _ = call(headers={
            "Origin": "http://example.invalid",
            "Access-Control-Request-Method": "POST",
        }, method="OPTIONS")
        self.assertIsNone(headers.get("Access-Control-Allow-Origin"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
