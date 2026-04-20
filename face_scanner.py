import cv2
import face_recognition
import os
import requests
import time
import numpy as np

FLASK_URL = "http://localhost:5000"
FACES_PATH = r"C:/Users/ahmed/OneDrive/Desktop/PFA/faces"
COOLDOWN_SECONDS = 30

# Load all known faces from the faces folder
known_encodings = []
known_ids = []

print("Loading face database...")
for filename in os.listdir(FACES_PATH):
    if filename.lower().endswith((".jpg", ".png", ".jpeg")):
        worker_id = os.path.splitext(filename)[0]
        img = face_recognition.load_image_file(os.path.join(FACES_PATH, filename))
        encodings = face_recognition.face_encodings(img)
        if encodings:
            known_encodings.append(encodings[0])
            known_ids.append(worker_id)
            print(f"  ✓ Loaded {worker_id}")

print(f"Database ready — {len(known_ids)} workers loaded.\n")

def mark_present(worker_id):
    try:
        requests.post(f"{FLASK_URL}/attendance/mark",
                      json={"worker_id": worker_id}, timeout=2)
        print(f"✓ Marked present: {worker_id}")
    except:
        print(f"Flask server offline — could not mark {worker_id}")

cap = cv2.VideoCapture(0)
last_marked = {}

print("Scanner running. Press Q to quit.")

while True:
    ret, frame = cap.read()
    if not ret:
        break

    # Shrink frame for faster processing
    small_frame = cv2.resize(frame, (0, 0), fx=0.25, fy=0.25)
    rgb_frame = cv2.cvtColor(small_frame, cv2.COLOR_BGR2RGB)

    # Detect faces
    face_locations = face_recognition.face_locations(rgb_frame)
    face_encodings = face_recognition.face_encodings(rgb_frame, face_locations)

    for (top, right, bottom, left), encoding in zip(face_locations, face_encodings):
        # Scale back up
        top, right, bottom, left = top*4, right*4, bottom*4, left*4

        matches = face_recognition.compare_faces(known_encodings, encoding, tolerance=0.5)
        distances = face_recognition.face_distance(known_encodings, encoding)

        label = "Unknown"
        color = (0, 0, 255)

        if len(distances) > 0:
            best_idx = np.argmin(distances)
            if matches[best_idx]:
                worker_id = known_ids[best_idx]
                label = worker_id
                color = (0, 255, 0)

                # Cooldown check
                now = time.time()
                if worker_id not in last_marked or (now - last_marked[worker_id]) > COOLDOWN_SECONDS:
                    last_marked[worker_id] = now
                    mark_present(worker_id)

        # Draw box and label
        cv2.rectangle(frame, (left, top), (right, bottom), color, 2)
        cv2.rectangle(frame, (left, bottom - 30), (right, bottom), color, -1)
        cv2.putText(frame, label, (left + 6, bottom - 8),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 1)

    cv2.imshow("FaceAttend - Scanner", frame)

    if cv2.waitKey(1) & 0xFF == ord('q'):
        break

cap.release()
cv2.destroyAllWindows()