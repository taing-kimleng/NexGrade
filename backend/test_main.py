# test_main.py
# Run this test suite using: pytest test_main.py

from fastapi.testclient import TestClient
from main import app

client = TestClient(app)


def test_read_root():
    response = client.get("/")
    assert response.status_code == 200
    assert response.json() == {
        "message": "Study Center API is running",
        "status": "success",
    }


def test_health_check():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {
        "status": "healthy",
    }


def test_get_features():
    response = client.get("/features")
    assert response.status_code == 200
    features = response.json()
    assert isinstance(features, list)
    assert "PDF Upload" in features
    assert "Smart Summary" in features
    assert "Khmer and English AI Responses" in features




def test_get_ai_status():
    response = client.get("/ai/status")
    assert response.status_code == 200
    data = response.json()
    assert data["ai_provider"] == "Google Gemini API"
    assert "status" in data


def test_get_supabase_status():
    response = client.get("/supabase/status")
    assert response.status_code == 200
    data = response.json()
    assert "connected" in data
