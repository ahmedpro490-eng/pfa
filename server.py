from flask import Flask, jsonify, request
from flask_cors import CORS
from datetime import date

app = Flask(__name__)
CORS(app)

# Stores worker IDs who scanned today
present_today = set()

@app.route("/attendance", methods=["GET"])
def get_attendance():
    return jsonify(list(present_today))

@app.route("/attendance/mark", methods=["POST"])
def mark_present():
    data = request.json
    worker_id = data.get("worker_id")
    if worker_id:
        present_today.add(worker_id)
        return jsonify({"status": "ok", "worker_id": worker_id})
    return jsonify({"status": "error"}), 400

@app.route("/attendance/reset", methods=["POST"])
def reset():
    present_today.clear()
    return jsonify({"status": "reset"})

if __name__ == "__main__":
    app.run(port=5000)

@app.route("/attendance/remove", methods=["POST"])
def mark_absent():
    data = request.json
    worker_id = data.get("worker_id")
    if worker_id:
        present_today.discard(worker_id)
        return jsonify({"status": "ok", "worker_id": worker_id})
    return jsonify({"status": "error"}), 400