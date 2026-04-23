from flask import Flask, jsonify, request
from flask_cors import CORS
from datetime import date
import json
import os

app = Flask(__name__)
CORS(app)

EMPLOYEES_JSON = r"C:/Users/ahmed/OneDrive/Desktop/PFA/employees.json"

present_today = set()
today_date = str(date.today())

# ── Helpers ───────────────────────────────────────────────────────────────────
def load_employees():
    if not os.path.exists(EMPLOYEES_JSON):
        return {"employees": []}
    with open(EMPLOYEES_JSON, "r", encoding="utf-8") as f:
        data = json.load(f)
    if isinstance(data, list):
        return {"employees": data}
    return data

def save_employees(data):
    with open(EMPLOYEES_JSON, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=4, ensure_ascii=False)

def check_reset():
    global present_today, today_date
    today = str(date.today())
    if today != today_date:
        present_today.clear()
        today_date = today
        print("[Server] New day — attendance reset.")

# ── Workers ───────────────────────────────────────────────────────────────────

@app.route("/workers", methods=["GET"])
def get_workers():
    data = load_employees()
    return jsonify(data["employees"])

@app.route("/workers/add", methods=["POST"])
def add_worker():
    new_worker = request.json
    if not new_worker.get("id") or not new_worker.get("name"):
        return jsonify({"status": "error", "reason": "id and name required"}), 400
    data = load_employees()
    data["employees"].append(new_worker)
    save_employees(data)
    print(f"[Server] Worker added: {new_worker['name']} ({new_worker['id']})")
    return jsonify({"status": "ok", "worker": new_worker})

@app.route("/workers/remove", methods=["POST"])
def remove_worker():
    worker_id = request.json.get("worker_id")
    if not worker_id:
        return jsonify({"status": "error"}), 400
    data = load_employees()
    data["employees"] = [e for e in data["employees"] if e.get("id") != worker_id]
    save_employees(data)
    present_today.discard(worker_id)
    print(f"[Server] Worker removed: {worker_id}")
    return jsonify({"status": "ok"})

# ── Attendance ────────────────────────────────────────────────────────────────

@app.route("/attendance", methods=["GET"])
def get_attendance():
    check_reset()
    return jsonify(list(present_today))

@app.route("/attendance/mark", methods=["POST"])
def mark_present():
    check_reset()
    worker_id = request.json.get("worker_id")
    if worker_id:
        present_today.add(worker_id)
        print(f"[Server] ✓ Marked present: {worker_id}")
        return jsonify({"status": "ok", "worker_id": worker_id})
    return jsonify({"status": "error"}), 400

@app.route("/attendance/remove", methods=["POST"])
def mark_absent():
    worker_id = request.json.get("worker_id")
    if worker_id:
        present_today.discard(worker_id)
        print(f"[Server] ✗ Marked absent: {worker_id}")
        return jsonify({"status": "ok", "worker_id": worker_id})
    return jsonify({"status": "error"}), 400

@app.route("/attendance/reset", methods=["POST"])
def reset():
    present_today.clear()
    print("[Server] Attendance manually reset.")
    return jsonify({"status": "reset"})

if __name__ == "__main__":
    print("FaceAttend server running on http://localhost:5000")
    app.run(port=5000)