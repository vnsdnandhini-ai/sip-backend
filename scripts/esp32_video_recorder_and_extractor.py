#!/usr/bin/env python3
"""
esp32_video_recorder_and_extractor.py

Continuous Video Recording & Real-Time Frame Extraction Engine
for ESP32-CAM Conveyor Belt Defect & Seed Inspection.

FEATURES:
1. Connects to ESP32-CAM MJPEG Video Stream (e.g. http://192.168.x.x:81/stream) via OpenCV.
2. Encodes and records continuous high-definition video directly to an MP4 file on disk.
3. Automatically evaluates image sharpness (Laplacian variance) to reject motion-blurred frames.
4. Extracts clean, high-resolution specimen frames:
   - By time interval (e.g. 1 frame every 1.5 seconds), OR
   - By conveyor motion/presence detection (seed enters inspection zone).
5. Ingests extracted frames into SIP Version 2 backend (POST /api/esp32-cam/frame)
   for foliar/seed pathometry, chromatic phenotyping (ExG/VARI), and anomaly heatmapping.
6. Works with physical ESP32-CAM OR simulated synthetic conveyor video for testing.
"""

import cv2
import time
import os
import sys
import argparse
import datetime
import requests
import numpy as np

DEFAULT_STREAM_URL = "http://192.168.29.197:81/stream"
DEFAULT_BACKEND_URL = "http://localhost:3001"
OUTPUT_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "backend", "uploads", "recordings")

os.makedirs(OUTPUT_DIR, exist_ok=True)

def parse_args():
    parser = argparse.ArgumentParser(description="ESP32-CAM Video Recorder & Frame Extractor")
    parser.add_argument("--stream", type=str, default=DEFAULT_STREAM_URL, help="ESP32-CAM stream URL or 'demo' for synthetic conveyor stream")
    parser.add_argument("--backend", type=str, default=DEFAULT_BACKEND_URL, help="SIP Backend URL")
    parser.add_argument("--record", action="store_true", default=True, help="Record continuous video to MP4")
    parser.add_argument("--interval", type=float, default=1.5, help="Seconds between frame extractions")
    parser.add_argument("--min-sharpness", type=float, default=60.0, help="Minimum Laplacian variance to reject blur")
    parser.add_argument("--device-id", type=str, default="ESP32-CAM-01", help="Device identifier")
    parser.add_argument("--max-storage-mb", type=float, default=1024.0, help="Maximum local disk space (MB) before auto-purging oldest recordings")
    parser.add_argument("--keep-video", action="store_true", default=False, help="Keep video files permanently (default: False - video is auto-deleted after frame extraction)")
    parser.add_argument("--video-file", type=str, default=None, help="Process an existing video file, extract specimen frames, and delete the video")
    parser.add_argument("--segment-seconds", type=float, default=30.0, help="Duration of ephemeral rolling video buffer before auto-deleting (seconds)")
    parser.add_argument("--keep-clean-frames", action="store_true", default=False, help="Keep clean frames with no defect (default: False - only anomalies kept)")
    return parser.parse_args()

def enforce_local_storage_quota(directory, max_mb=1024.0):
    """
    Guarantees zero bloat on local disk and zero cloud storage usage.
    If recordings directory exceeds max_mb, auto-purges oldest video files.
    """
    try:
        files = []
        total_size = 0
        for entry in os.scandir(directory):
            if entry.is_file() and (entry.name.endswith(".mp4") or entry.name.endswith(".jpg")):
                stat = entry.stat()
                total_size += stat.st_size
                files.append((entry.path, stat.st_mtime, stat.st_size))

        total_mb = total_size / (1024 * 1024)
        if total_mb > max_mb:
            # Sort files oldest first
            files.sort(key=lambda x: x[1])
            freed_bytes = 0
            purged_count = 0
            for file_path, _, size in files:
                try:
                    os.remove(file_path)
                    freed_bytes += size
                    purged_count += 1
                    if (total_size - freed_bytes) / (1024 * 1024) <= (max_mb * 0.85):
                        break
                except Exception:
                    pass
            print(f"[DISK CLEANUP] Auto-purged {purged_count} oldest recordings to keep disk usage under {max_mb:.0f} MB.")
    except Exception as e:
        print(f"[WARN] Local storage check: {e}")

def calculate_sharpness(frame):
    """Computes Laplacian variance. Higher value = sharper focus, lower = motion blur."""
    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    return cv2.Laplacian(gray, cv2.CV_64F).var()

def send_frame_to_backend(backend_url, device_id, frame):
    """Encodes frame as JPEG and posts to SIP Version 2 AI inspection pipeline."""
    endpoint = f"{backend_url}/api/esp32-cam/frame?deviceId={device_id}"
    success, encoded_jpg = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 92])
    if not success:
        return None

    try:
        response = requests.post(
            endpoint,
            data=encoded_jpg.tobytes(),
            headers={
                "Content-Type": "image/jpeg",
                "x-device-id": device_id
            },
            timeout=4.0
        )
        if response.status_code == 200:
            try:
                return response.json()
            except Exception:
                return {"status": "ok", "raw": response.text[:100]}
        else:
            return {"error": f"HTTP {response.status_code}"}
    except Exception as e:
        return {"error": str(e)}

def generate_synthetic_conveyor_frame(frame_num, width=640, height=480):
    """Generates synthetic conveyor stream with moving seeds/tablets for offline testing."""
    frame = np.full((height, width, 3), (35, 38, 46), dtype=np.uint8) # Dark conveyor belt

    # Conveyor belt track markings
    cv2.line(frame, (0, 80), (width, 80), (70, 75, 85), 2)
    cv2.line(frame, (0, height - 80), (width, height - 80), (70, 75, 85), 2)

    # Simulated seed/specimen moving across screen
    x = int((frame_num * 6) % (width + 120)) - 60
    y = height // 2

    # Draw seed body
    cv2.ellipse(frame, (x, y), (45, 28), 15, 0, 360, (55, 145, 95), -1)
    cv2.ellipse(frame, (x, y), (45, 28), 15, 0, 360, (30, 95, 60), 2)

    # Occasional defect (dark spot / crack) every 3rd seed
    seed_cycle = (frame_num * 6) // (width + 120)
    if seed_cycle % 3 == 0:
        cv2.circle(frame, (x + 10, y - 5), 8, (20, 20, 90), -1) # Dark rot lesion
        cv2.line(frame, (x - 15, y), (x + 5, y + 10), (15, 15, 60), 2)

    # Timecode watermark
    timestamp = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S.%f")[:-3]
    cv2.putText(frame, f"ESP32-CAM [STREAM] - {timestamp}", (15, 40), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (200, 220, 255), 2)
    return frame

def process_video_file(args):
    """
    Processes a pre-recorded video file, extracts candidate frames for AI defect inspection,
    and automatically DELETES the source video file once extraction is complete.
    """
    video_path = args.video_file
    if not os.path.exists(video_path):
        print(f"[ERROR] Video file not found: {video_path}")
        return

    print("=" * 70)
    print("  PRE-RECORDED VIDEO EXTRACTION & AUTO-DELETE ENGINE")
    print(f"  Source Video      : {video_path}")
    print(f"  Extraction Mode   : Interval (Every {args.interval}s)")
    print(f"  Video Retention   : {'KEEP PERMANENTLY' if args.keep_video else 'AUTO-DELETE AFTER EXTRACTION (0 MB Saved)'}")
    print(f"  Clean Frame Policy: {'KEEP ALL' if args.keep_clean_frames else 'DISCARD NORMAL (Keep only anomalies)'}")
    print("=" * 70)

    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        print(f"[ERROR] Unable to open video file: {video_path}")
        return

    fps = cap.get(cv2.CAP_PROP_FPS) or 20.0
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    duration_sec = total_frames / fps if fps > 0 else 0
    print(f"[INFO] Video loaded: {total_frames} frames, {duration_sec:.1f}s duration @ {fps:.1f} FPS\n")

    frame_interval = int(fps * args.interval)
    if frame_interval < 1:
        frame_interval = 1

    timestamp_str = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
    extracted_count = 0
    frame_idx = 0
    anomalies_detected = 0

    while True:
        ret, frame = cap.read()
        if not ret or frame is None:
            break

        frame_idx += 1
        if frame_idx % frame_interval == 0:
            sharpness = calculate_sharpness(frame)
            if sharpness >= args.min_sharpness:
                extracted_count += 1
                frame_name = f"extracted_{timestamp_str}_{extracted_count:04d}.jpg"
                frame_path = os.path.join(OUTPUT_DIR, frame_name)
                cv2.imwrite(frame_path, frame, [cv2.IMWRITE_JPEG_QUALITY, 95])

                # Send to SIP Version 2 AI inspection pipeline
                analysis = send_frame_to_backend(args.backend, args.device_id, frame)
                is_defective = False
                defect_label = "Clean"
                defect_pct = 0.0

                if analysis and "analysis" in analysis:
                    res = analysis["analysis"]
                    is_defective = res.get("isAnomaly", False) or (res.get("defectPercent", 0) > 4.0)
                    defect_label = res.get("detectedDefect", "None")
                    defect_pct = res.get("defectPercent", 0.0)

                if is_defective:
                    anomalies_detected += 1
                    print(f"  [FRAME #{extracted_count:03d}] ANOMALY DETECTED: {defect_label} ({defect_pct}% Area) -> Saved to {frame_name}")
                else:
                    if not args.keep_clean_frames:
                        try:
                            if os.path.exists(frame_path):
                                os.remove(frame_path)
                        except Exception:
                            pass
                        print(f"  [FRAME #{extracted_count:03d}] Normal Specimen ({defect_pct}%) -> Discarded per zero-bloat policy")
                    else:
                        print(f"  [FRAME #{extracted_count:03d}] Normal Specimen ({defect_pct}%) -> Saved to {frame_name}")

    cap.release()

    print("\n" + "=" * 70)
    print("  EXTRACTION COMPLETE REPORT")
    print(f"  Processed Frames   : {frame_idx}/{total_frames}")
    print(f"  Extracted Stills   : {extracted_count}")
    print(f"  Anomalies Detected : {anomalies_detected}")

    # Auto-delete video file after images are extracted!
    if not args.keep_video:
        try:
            size_mb = os.path.getsize(video_path) / (1024 * 1024)
            os.remove(video_path)
            print(f"  [AUTO-PURGE] Video file '{os.path.basename(video_path)}' was DELETED after image extraction!")
            print(f"  [STORAGE SAVED] Reclaimed {size_mb:.2f} MB of disk space. 0 MB video permanently saved.")
        except Exception as e:
            print(f"  [WARN] Failed to delete video: {e}")
    else:
        print(f"  [STORAGE] Video preserved as requested: {video_path}")
    print("=" * 70)

def main():
    args = parse_args()

    # Route to file processing if --video-file was supplied
    if args.video_file:
        process_video_file(args)
        return

    print("=" * 70)
    print("  ESP32-CAM CONTINUOUS VIDEO RECORDER & DEFECT EXTRACTOR")
    print(f"  Target Stream URL : {args.stream}")
    print(f"  Backend Endpoint  : {args.backend}")
    print(f"  Output Directory  : {OUTPUT_DIR}")
    print(f"  Extraction Mode   : Interval (Every {args.interval}s)")
    print(f"  Video Retention   : {'KEEP PERMANENTLY' if args.keep_video else 'AUTO-DELETE AFTER EXTRACTION (0 MB Saved)'}")
    print(f"  Storage Target    : 100% LOCAL DISK ONLY (ZERO Supabase Upload)")
    print(f"  Storage Quota     : {args.max_storage_mb:.0f} MB Local Cap (Auto-Prune)")
    print("=" * 70)

    # Enforce disk quota before starting new session
    enforce_local_storage_quota(OUTPUT_DIR, args.max_storage_mb)

    use_demo_stream = (args.stream.lower() == "demo")
    cap = None

    if not use_demo_stream:
        print(f"\n[INFO] Connecting to hardware stream at {args.stream} ...")
        cap = cv2.VideoCapture(args.stream)
        # Give connection 3 seconds to negotiate
        time.sleep(1.0)
        if not cap.isOpened():
            print(f"[WARN] Unable to reach hardware camera at {args.stream}")
            print("[INFO] Automatically switching to high-fidelity synthetic conveyor stream for verification!")
            use_demo_stream = True

    # Setup Video Recording (Ephemeral rolling buffer mode by default)
    timestamp_str = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
    video_filename = f"temp_conveyor_run_{timestamp_str}.mp4"
    video_filepath = os.path.join(OUTPUT_DIR, video_filename)

    width = 640
    height = 480
    fps = 20.0
    video_writer = None
    fourcc = cv2.VideoWriter_fourcc(*"mp4v")

    if args.record:
        video_writer = cv2.VideoWriter(video_filepath, fourcc, fps, (width, height))
        print(f"[RECORDER] Ephemeral video buffer started: {video_filepath}")
        if not args.keep_video:
            print("           Policy: Auto-delete video segments after frame extraction (0 MB permanent storage).")

    last_extract_time = 0
    segment_start_time = time.time()
    frame_count = 0
    extracted_count = 0
    start_time = time.time()

    print("\n[STREAMING] Video processing active. Press Ctrl+C in terminal to stop.\n")

    try:
        while True:
            current_time = time.time()
            frame = None

            if use_demo_stream:
                frame = generate_synthetic_conveyor_frame(frame_count, width, height)
                time.sleep(1.0 / fps) # Emulate 20 FPS
            else:
                ret, frame = cap.read()
                if not ret or frame is None:
                    print("[WARN] Frame drop from camera. Reconnecting...")
                    time.sleep(0.5)
                    cap = cv2.VideoCapture(args.stream)
                    continue
                if frame.shape[1] != width or frame.shape[0] != height:
                    frame = cv2.resize(frame, (width, height))

            frame_count += 1

            # 1. Write frame to rolling ephemeral video buffer
            if video_writer:
                video_writer.write(frame)

            # Rolling segment rotation: Auto-delete completed segment once frames are extracted
            if args.record and (current_time - segment_start_time >= args.segment_seconds):
                if video_writer:
                    video_writer.release()
                if not args.keep_video and os.path.exists(video_filepath):
                    try:
                        seg_mb = os.path.getsize(video_filepath) / (1024 * 1024)
                        os.remove(video_filepath)
                        print(f"[{datetime.datetime.now().strftime('%H:%M:%S')}] [AUTO-PURGE] Ephemeral video segment ({seg_mb:.2f} MB) auto-deleted after extraction.")
                    except Exception:
                        pass
                # Start new rolling segment
                timestamp_str = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
                video_filename = f"temp_conveyor_run_{timestamp_str}.mp4"
                video_filepath = os.path.join(OUTPUT_DIR, video_filename)
                video_writer = cv2.VideoWriter(video_filepath, fourcc, fps, (width, height))
                segment_start_time = current_time

            # 2. Extract frame if interval elapsed
            if current_time - last_extract_time >= args.interval:
                sharpness = calculate_sharpness(frame)
                
                # Check sharpness to avoid motion-blurred conveyor frames
                if sharpness >= args.min_sharpness or use_demo_stream:
                    extracted_count += 1
                    last_extract_time = current_time

                    # Save extracted still frame
                    frame_name = f"frame_{timestamp_str}_{extracted_count:04d}.jpg"
                    frame_path = os.path.join(OUTPUT_DIR, frame_name)
                    cv2.imwrite(frame_path, frame, [cv2.IMWRITE_JPEG_QUALITY, 95])

                    # Ingest to SIP AI Inspection Backend
                    analysis = send_frame_to_backend(args.backend, args.device_id, frame)
                    
                    # Console summary line
                    elapsed = current_time - start_time
                    current_fps = frame_count / elapsed if elapsed > 0 else 0
                    file_size_mb = (os.path.getsize(video_filepath) / (1024 * 1024)) if os.path.exists(video_filepath) else 0

                    is_defective = False
                    status_msg = "Extracted"
                    if analysis and "analysis" in analysis:
                        res = analysis["analysis"]
                        is_defective = res.get('isAnomaly', False) or (res.get('defectPercent', 0) > 4.0)
                        status_msg = f"Defect: {res.get('detectedDefect', 'None')} ({res.get('defectPercent', 0)}% area)"
                    elif analysis and "error" in analysis:
                        status_msg = f"Backend offline ({analysis['error']})"

                    # Discard clean still image if keep_clean_frames is False
                    if not is_defective and not args.keep_clean_frames:
                        try:
                            if os.path.exists(frame_path):
                                os.remove(frame_path)
                            status_msg += " -> Discarded (clean)"
                        except Exception:
                            pass

                    print(f"[{datetime.datetime.now().strftime('%H:%M:%S')}] Frame #{extracted_count:03d} | Sharpness: {sharpness:5.1f} | Stream: {current_fps:4.1f} FPS | Rec Buffer: {file_size_mb:4.1f} MB | {status_msg}")

    except KeyboardInterrupt:
        print("\n[STOP] User stopped video processing.")
    finally:
        if cap:
            cap.release()
        if video_writer:
            video_writer.release()
        total_time = time.time() - start_time
        final_size_mb = (os.path.getsize(video_filepath) / (1024 * 1024)) if (video_filepath and os.path.exists(video_filepath)) else 0

        # Auto-delete final ephemeral video file if not keeping video
        if not args.keep_video and video_filepath and os.path.exists(video_filepath):
            try:
                os.remove(video_filepath)
                video_retention_summary = f"AUTO-DELETED (Freed {final_size_mb:.2f} MB) - 0 MB Permanent Video"
            except Exception as e:
                video_retention_summary = f"Deletion pending: {e}"
        else:
            video_retention_summary = f"{video_filepath} ({final_size_mb:.2f} MB)"

        print("\n" + "=" * 70)
        print("  SESSION SUMMARY REPORT")
        print(f"  Duration           : {total_time:.1f} seconds")
        print(f"  Total Video Frames : {frame_count}")
        print(f"  Average FPS        : {(frame_count / total_time):.1f} FPS" if total_time > 0 else "N/A")
        print(f"  Extracted Frames   : {extracted_count}")
        print(f"  Video Retention    : {video_retention_summary}")
        print(f"  Cloud / Supabase   : 0 MB (Zero cloud uploads)")
        print("=" * 70)
        enforce_local_storage_quota(OUTPUT_DIR, args.max_storage_mb)
        enforce_local_storage_quota(OUTPUT_DIR, args.max_storage_mb)

if __name__ == "__main__":
    main()
