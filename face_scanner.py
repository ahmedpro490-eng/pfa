import cv2
import face_recognition
import os
import requests
import time
import numpy as np
import json
import shutil

# ─── CONFIG ───────────────────────────────────────────────────────────────────
FLASK_URL        = "http://localhost:5000"
FACES_PATH       = r"C:/Users/ahmed/OneDrive/Desktop/PFA/faces"
CAPTURED_PATH    = r"C:/Users/ahmed/OneDrive/Desktop/PFA/Captured"
EMPLOYEES_JSON   = r"C:/Users/ahmed/OneDrive/Desktop/PFA/employees.json"
COOLDOWN_SECONDS = 30
UNKNOWN_COOLDOWN = 60   # seconds before prompting for the same unknown face again

# ─── SETUP FOLDERS ────────────────────────────────────────────────────────────
os.makedirs(FACES_PATH, exist_ok=True)
os.makedirs(CAPTURED_PATH, exist_ok=True)

# ─── LOAD KNOWN FACES ─────────────────────────────────────────────────────────
known_encodings = []
known_ids = []

def load_face_database():
    global known_encodings, known_ids
    known_encodings = []
    known_ids = []
    print("Loading face database...")
    for filename in os.listdir(FACES_PATH):
        if filename.lower().endswith((".jpg", ".png", ".jpeg")):
            worker_id = filename.split(".")[0]
            img = face_recognition.load_image_file(os.path.join(FACES_PATH, filename))
            encodings = face_recognition.face_encodings(img)
            if encodings:
                known_encodings.append(encodings[0])
                known_ids.append(worker_id)
                print(f"  ✓ Loaded {worker_id}")
    print(f"Database ready — {len(known_ids)} workers loaded.\n")

load_face_database()

# ─── EMPLOYEES JSON HELPERS ───────────────────────────────────────────────────
def load_employees():
    if not os.path.exists(EMPLOYEES_JSON):
        return {"employees": []}
    with open(EMPLOYEES_JSON, "r", encoding="utf-8") as f:
        data = json.load(f)
    # Handle both formats: {"employees": [...]} and [...]
    if isinstance(data, list):
        return {"employees": data}
    return data

def save_employees(data):
    with open(EMPLOYEES_JSON, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=4, ensure_ascii=False)

# ─── MARK PRESENT VIA FLASK ───────────────────────────────────────────────────
def mark_present(worker_id):
    try:
        requests.post(f"{FLASK_URL}/attendance/mark",
                      json={"worker_id": worker_id}, timeout=2)
        print(f"✓ Marked present: {worker_id}")
    except:
        print(f"Flask server offline — could not mark {worker_id}")

# ─── ENROLL UNKNOWN FACE ──────────────────────────────────────────────────────
def enroll_unknown(frame):
    """
    Called when an unknown face is detected.
    Saves the captured frame, prompts for info in terminal,
    adds to employees.json and faces/ folder, reloads the DB.
    """
    print("\n" + "="*50)
    print("  UNKNOWN FACE DETECTED")
    print("="*50)
    print("Press C to capture and enroll, or S to skip.\n")

    while True:
        key = input("Your choice (c/s): ").strip().lower()
        if key == "s":
            print("Skipped.\n")
            return
        if key == "c":
            break

    # Get worker info
    print("\nEnter worker information:")
    worker_id  = input("  Worker ID (e.g. EMP008): ").strip()
    name       = input("  Full Name               : ").strip()
    role       = input("  Role / Position         : ").strip()
    department = input("  Department              : ").strip()
    age        = input("  Age                     : ").strip()

    if not worker_id or not name:
        print("Worker ID and Name are required. Skipping.\n")
        return

    # Save captured image to faces/ (used by face_recognition scanner)
    face_filename = f"{worker_id}.jpg"
    face_save_path = os.path.join(FACES_PATH, face_filename)
    cv2.imwrite(face_save_path, frame)

    # Also save a copy to Captured/ (used by employees.json)
    captured_save_path = os.path.join(CAPTURED_PATH, face_filename)
    shutil.copy(face_save_path, captured_save_path)

    # Add to employees.json
    data = load_employees()
    data["employees"].append({
        "id":         worker_id,
        "name":       name,
        "image":      captured_save_path,
        "role":       role,
        "department": department,
        "age":        age
    })
    save_employees(data)

    print(f"\n✓ {name} ({worker_id}) enrolled successfully!")
    print(f"  Photo saved to: {face_save_path}")
    print(f"  Added to employees.json\n")

    # Reload face database so scanner recognizes them immediately
    load_face_database()

# ─── MAIN SCANNER LOOP ────────────────────────────────────────────────────────
cap = cv2.VideoCapture(0)
last_marked  = {}   # worker_id -> timestamp (known faces cooldown)
last_unknown = 0    # timestamp of last unknown face prompt

print("Scanner running. Press Q to quit.")

while True:
    ret, frame = cap.read()
    if not ret:
        break

    # Shrink frame for faster processing
    small_frame = cv2.resize(frame, (0, 0), fx=0.25, fy=0.25)
    rgb_frame   = cv2.cvtColor(small_frame, cv2.COLOR_BGR2RGB)

    face_locations = face_recognition.face_locations(rgb_frame)
    face_encodings = face_recognition.face_encodings(rgb_frame, face_locations)

    unknown_detected = False

    for (top, right, bottom, left), encoding in zip(face_locations, face_encodings):
        # Scale back up
        top, right, bottom, left = top*4, right*4, bottom*4, left*4

        label = "Unknown"
        color = (0, 0, 255)

        if known_encodings:
            matches   = face_recognition.compare_faces(known_encodings, encoding, tolerance=0.5)
            distances = face_recognition.face_distance(known_encodings, encoding)

            if len(distances) > 0:
                best_idx = int(np.argmin(distances))
                if matches[best_idx]:
                    worker_id = known_ids[best_idx]
                    label = worker_id
                    color = (0, 255, 0)

                    # Cooldown check before marking present
                    now = time.time()
                    if worker_id not in last_marked or (now - last_marked[worker_id]) > COOLDOWN_SECONDS:
                        last_marked[worker_id] = now
                        mark_present(worker_id)
                else:
                    unknown_detected = True
        else:
            unknown_detected = True

        # Draw bounding box and label
        cv2.rectangle(frame, (left, top), (right, bottom), color, 2)
        cv2.rectangle(frame, (left, bottom - 30), (right, bottom), color, -1)
        cv2.putText(frame, label, (left + 6, bottom - 8),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 1)

    # If unknown face detected and cooldown passed, pause and prompt
    if unknown_detected:
        now = time.time()
        if (now - last_unknown) > UNKNOWN_COOLDOWN:
            last_unknown = now
            cv2.imshow("FaceAttend - Scanner", frame)
            cv2.waitKey(1)
            enroll_unknown(frame)  # pauses here until user responds

    cv2.imshow("FaceAttend - Scanner", frame)

    if cv2.waitKey(1) & 0xFF == ord('q'):
        break

cap.release()
cv2.destroyAllWindows()