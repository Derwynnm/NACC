#!/usr/bin/env python3
"""
NACC Field Agent — Console Bridging Script

Connects a Cisco Catalyst switch serial console (via USB-to-serial adapter) to the
NACC backend over WebSocket, allowing engineers to interact with the device through
the NACC browser UI before the switch has an IP address.

Architecture:
  [Switch] --console cable-- [This laptop] --WebSocket--> [NACC Backend] <--> [Browser]

Usage:
  python nacc-agent.py --port /dev/ttyUSB0 --url https://nacc.example.org --token <TOKEN>

  Optional args:
    --baud 9600          Serial baud rate (default: 9600)
    --tech "John Smith"  Tech name shown in NACC UI (default: current OS username)

Requirements (see requirements-agent.txt):
  pip install pyserial python-socketio websocket-client

Getting a token:
  Log in to NACC and copy your session token from browser dev tools (Application →
  Local Storage → nacc_token), or ask your NACC administrator to generate one.
"""

import argparse
import getpass
import sys
import threading
import time

try:
    import serial
except ImportError:
    print("[ERROR] pyserial is not installed. Run: pip install pyserial")
    sys.exit(1)

try:
    import socketio
except ImportError:
    print("[ERROR] python-socketio is not installed. Run: pip install python-socketio websocket-client")
    sys.exit(1)


# ── Argument parsing ──────────────────────────────────────────────────────────

parser = argparse.ArgumentParser(
    description="NACC Field Agent — bridges a serial console to the NACC backend"
)
parser.add_argument("--port",  required=True,  help="Serial port, e.g. /dev/ttyUSB0 or COM3")
parser.add_argument("--url",   required=True,  help="NACC backend URL, e.g. https://nacc.example.org")
parser.add_argument("--token", required=True,  help="NACC auth token (Bearer token from login)")
parser.add_argument("--baud",  default=9600,   type=int, help="Baud rate (default: 9600)")
parser.add_argument("--tech",  default=None,   help="Tech name shown in NACC UI (default: OS username)")
args = parser.parse_args()

TECH_NAME   = args.tech or getpass.getuser()
SERIAL_PORT = args.port
BAUD_RATE   = args.baud
NACC_URL    = args.url.rstrip('/')
TOKEN       = args.token

MAX_RECONNECT_ATTEMPTS = 5
RECONNECT_DELAY        = 5  # seconds


# ── Serial connection ─────────────────────────────────────────────────────────

def open_serial() -> serial.Serial:
    """Open the serial port and return the connection."""
    try:
        conn = serial.Serial(
            port=SERIAL_PORT,
            baudrate=BAUD_RATE,
            timeout=0,          # Non-blocking reads
            write_timeout=5,
        )
        print(f"[Serial] Opened {SERIAL_PORT} at {BAUD_RATE} baud")
        return conn
    except serial.SerialException as e:
        print(f"[ERROR] Cannot open serial port {SERIAL_PORT}: {e}")
        print("        Check the port name and ensure no other process is using it.")
        sys.exit(1)


# ── Socket.io client ──────────────────────────────────────────────────────────

sio  = socketio.Client(logger=False, engineio_logger=False)
ser  = None  # Will be set after serial opens
_running = threading.Event()
_running.set()


@sio.event(namespace='/agent')
def connect():
    print(f"[NACC] Connected to {NACC_URL}")
    sio.emit('agent:register', {
        'techName':   TECH_NAME,
        'serialPort': SERIAL_PORT,
        'baudRate':   BAUD_RATE,
    }, namespace='/agent')
    print(f"[NACC] Session registered — tech: {TECH_NAME}, port: {SERIAL_PORT}")
    print(f"[NACC] You can now interact with this console from the NACC browser UI.")
    print(f"       Press Ctrl+C to disconnect.\n")


@sio.event(namespace='/agent')
def connect_error(data):
    print(f"[NACC] Connection failed: {data}")
    if 'Unauthorized' in str(data):
        print("[ERROR] Invalid token. Verify your NACC auth token and try again.")
        _running.clear()


@sio.event(namespace='/agent')
def disconnect():
    print("[NACC] Disconnected from backend")


@sio.on('agent:push-line', namespace='/agent')
def on_push_line(data):
    """Backend is pushing a config line to the device — write it to the serial port."""
    line     = data.get('line', '')
    delay_ms = data.get('delayMs', 200)
    if ser and ser.is_open:
        try:
            ser.write((line + '\r\n').encode('utf-8', errors='replace'))
            ser.flush()
        except serial.SerialException as e:
            print(f"[Serial] Write error: {e}")
    time.sleep(delay_ms / 1000.0)


@sio.on('agent:push-done', namespace='/agent')
def on_push_done(_data):
    print("[NACC] Config push complete.")


@sio.on('agent:input', namespace='/agent')
def on_input(data):
    """Keystroke from the browser terminal — write raw bytes to serial."""
    raw = data.get('data', '')
    if ser and ser.is_open and raw:
        try:
            ser.write(raw.encode('utf-8', errors='replace'))
            ser.flush()
        except serial.SerialException as e:
            print(f"[Serial] Write error: {e}")


# ── Serial reader thread ──────────────────────────────────────────────────────

def serial_reader():
    """
    Continuously reads from the serial port and forwards data to the NACC backend.
    Runs in a daemon thread so it exits automatically when the main thread exits.
    """
    print("[Serial] Reader thread started")
    while _running.is_set():
        if not (ser and ser.is_open):
            time.sleep(0.1)
            continue
        try:
            chunk = ser.read(4096)
            if chunk:
                # Decode with 'replace' so partial/garbage bytes don't crash us
                text = chunk.decode('utf-8', errors='replace')
                sio.emit('agent:data', {'data': text}, namespace='/agent')
        except serial.SerialException as e:
            print(f"[Serial] Read error: {e}")
            time.sleep(0.5)
        except Exception:
            time.sleep(0.1)


# ── Main ──────────────────────────────────────────────────────────────────────

def main():
    global ser

    print(f"""
  ╔══════════════════════════════════════════════════════════╗
  ║           NACC Field Agent — Console Bridge              ║
  ╠══════════════════════════════════════════════════════════╣
  ║  Tech:    {TECH_NAME:<46} ║
  ║  Port:    {SERIAL_PORT:<46} ║
  ║  Baud:    {str(BAUD_RATE):<46} ║
  ║  Server:  {NACC_URL:<46} ║
  ╚══════════════════════════════════════════════════════════╝
""")

    # Open serial port first — fail fast if it's not accessible
    ser = open_serial()

    # Start the serial reader daemon thread
    reader = threading.Thread(target=serial_reader, daemon=True)
    reader.start()

    # Connect to NACC with retry logic
    attempt = 0
    while _running.is_set() and attempt < MAX_RECONNECT_ATTEMPTS:
        try:
            attempt += 1
            if attempt > 1:
                print(f"[NACC] Reconnect attempt {attempt}/{MAX_RECONNECT_ATTEMPTS}...")

            sio.connect(
                NACC_URL,
                namespaces=['/agent'],
                auth={'token': TOKEN},
                transports=['websocket'],
                wait_timeout=10,
            )
            sio.wait()   # Block until disconnect
            attempt = 0  # Reset on clean disconnect (will reconnect)

        except socketio.exceptions.ConnectionError as e:
            print(f"[NACC] Connection error: {e}")
            if attempt < MAX_RECONNECT_ATTEMPTS:
                print(f"[NACC] Retrying in {RECONNECT_DELAY}s...")
                time.sleep(RECONNECT_DELAY)
        except KeyboardInterrupt:
            print("\n[Agent] Ctrl+C — shutting down...")
            break

    _running.clear()
    if ser and ser.is_open:
        ser.close()
        print("[Serial] Port closed")
    print("[Agent] Disconnected. Session log has been committed to Gitea.")


if __name__ == '__main__':
    main()
