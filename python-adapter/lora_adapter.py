import socket, struct, json, os, base64, threading, time
from typing import Optional, Dict, Any
from fastapi import FastAPI, HTTPException, Header, Depends
from fastapi.middleware.cors import CORSMiddleware
import uvicorn, requests

# ===== ENV =====
HOST = "0.0.0.0"                     # TCP for GW
PORT = 5000
HTTP_HOST = os.getenv("HTTP_HOST", "127.0.0.1")  # HTTP for Nest (internal only)
HTTP_PORT = int(os.getenv("HTTP_PORT", "8000"))
API_KEY   = os.getenv("API_KEY", "change-me")

DEV_EUI_DEF = os.getenv("DEV_EUI", "2c6b6f2c00001613")
FPORT_DEF   = int(os.getenv("FPORT", "223"))
ADDR_DEF    = os.getenv("DEVICE_ADDR_HEX", "00000001")

API_INGEST_URL = os.getenv("API_INGEST_URL", "")
API_INGEST_KEY = os.getenv("API_INGEST_KEY", "")

# ===== CRC16/MODBUS (LE) =====
def crc16_modbus_le(data: bytes) -> bytes:
    crc = 0xFFFF
    for b in data:
        crc ^= b
        for _ in range(8):
            if crc & 1: crc = (crc >> 1) ^ 0xA001
            else:       crc >>= 1
    return struct.pack("<H", crc & 0xFFFF)

# ===== SHUNCOM payload =====
def shuncom_on(addr_hex: str) -> bytes:
    prefix = bytes.fromhex("150A" + addr_hex + "05" + "00")
    return prefix + crc16_modbus_le(prefix)

def shuncom_off(addr_hex: str) -> bytes:
    prefix = bytes.fromhex("150A" + addr_hex + "05" + "01")
    return prefix + crc16_modbus_le(prefix)

def shuncom_dim(addr_hex: str, pct: int) -> bytes:
    pct = max(0, min(100, int(pct)))
    prefix = bytes.fromhex("150A" + addr_hex + "04" + f"{pct:02X}")
    return prefix + crc16_modbus_le(prefix)

# ===== Four-Faith TCP frame =====
def build_tcp_frame(frame_type: int, json_obj: dict) -> bytes:
    body = json.dumps(json_obj, separators=(",", ":")).encode()
    header = b"\xFE\x01" + struct.pack(">H", len(body)) + bytes([frame_type]) + os.urandom(2)
    return header + body

def make_downlink(dev_eui: str, raw_data: bytes, confirmed=True, fport=FPORT_DEF) -> bytes:
    return build_tcp_frame(0x02, {
        "devEui": dev_eui,
        "confirmed": bool(confirmed),
        "fPort": int(fport),
        "data": base64.b64encode(raw_data).decode()
    })

# ===== GW TCP handling =====
gw_conn: Optional[socket.socket] = None
gw_lock = threading.Lock()
_last_rx_at = 0.0
_last_tx_at = 0.0
_last_rx: Optional[Dict[str, Any]] = None
_last_tx: Optional[Dict[str, Any]] = None

def forward_to_api(obj: Dict[str, Any]):
    if not API_INGEST_URL: return
    try:
        requests.post(API_INGEST_URL, json=obj, headers={"x-api-key": API_INGEST_KEY}, timeout=3)
    except Exception:
        pass

def handle_gateway(conn: socket.socket, addr):
    global gw_conn, _last_rx_at, _last_rx
    print(f"[GW connected] {addr}")
    with gw_lock: gw_conn = conn
    try:
        while True:
            hdr = conn.recv(2)
            if not hdr: break
            if hdr != b"\xFE\x01": continue
            lb = conn.recv(2)
            if len(lb) < 2: break
            json_len = struct.unpack(">H", lb)[0]
            typ = conn.recv(1)
            _ = conn.recv(2)
            body = b""
            while len(body) < json_len:
                chunk = conn.recv(json_len - len(body))
                if not chunk: break
                body += chunk
            try:
                js = json.loads(body.decode())
            except Exception:
                js = {"raw_hex": body.hex()}
            _last_rx = {"type": typ.hex(), "body": js}
            _last_rx_at = time.time()
            print(f"[RX type={typ.hex()}] {js}")
            forward_to_api({"type": typ.hex(), "body": js, "rx_at": _last_rx_at})
    finally:
        print(f"[GW disconnected] {addr}")
        with gw_lock:
            if gw_conn is conn: gw_conn = None
        conn.close()

def send_raw(dev_eui: str, fport: int, raw: bytes, note: str):
    global _last_tx_at, _last_tx, gw_conn
    frame = make_downlink(dev_eui, raw, confirmed=True, fport=fport)
    with gw_lock:
        if not gw_conn:
            print("ยังไม่มีการเชื่อมต่อจากเกตเวย์")
            return False
        try:
            gw_conn.sendall(frame)
        except (BrokenPipeError, ConnectionResetError, OSError) as e:
            print(f"[TX ERROR] Gateway connection lost: {e}")
            gw_conn = None
            return False
    _last_tx = {"note": note, "fPort": fport, "b64": base64.b64encode(raw).decode(), "devEui": dev_eui}
    _last_tx_at = time.time()
    print(f"[TX] {note} fPort={fport} devEui={dev_eui} data_b64={_last_tx['b64']}")
    return True

# ===== FastAPI =====
app = FastAPI(title="LoRa Adapter", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], allow_credentials=True, allow_methods=["*"], allow_headers=["*"],
)

def require_api_key(x_api_key: str = Header(default="")):
    if API_KEY and x_api_key != API_KEY:
        raise HTTPException(status_code=401, detail="Invalid API key")
    return True

@app.get("/health")
def health():
    return {"ok": True, "gateway_connected": bool(gw_conn)}

@app.get("/status", dependencies=[Depends(require_api_key)])
def status():
    return {"gateway_connected": bool(gw_conn),
            "last_rx": _last_rx, "last_rx_at": _last_rx_at,
            "last_tx": _last_tx, "last_tx_at": _last_tx_at}

def pick(v, default): return v if v not in (None, "") else default

def wait_for_gateway(timeout=5):
    """รอให้ Gateway reconnect สูงสุด timeout วินาที"""
    for _ in range(timeout * 2):
        if gw_conn: return True
        time.sleep(0.5)
    return False

@app.post("/on", dependencies=[Depends(require_api_key)])
def api_on(body: Dict[str, Any]):
    dev = pick(body.get("devEui"), DEV_EUI_DEF)
    fpt = int(pick(body.get("fPort"), FPORT_DEF))
    addr= pick(body.get("addrHex"), ADDR_DEF)
    if not gw_conn: raise HTTPException(503, "Gateway not connected")
    ok = send_raw(dev, fpt, shuncom_on(addr), "ON")
    return {"ok": bool(ok)}

@app.post("/off", dependencies=[Depends(require_api_key)])
def api_off(body: Dict[str, Any]):
    dev = pick(body.get("devEui"), DEV_EUI_DEF)
    fpt = int(pick(body.get("fPort"), FPORT_DEF))
    addr= pick(body.get("addrHex"), ADDR_DEF)
    if not gw_conn: raise HTTPException(503, "Gateway not connected")
    ok = send_raw(dev, fpt, shuncom_off(addr), "OFF")
    return {"ok": bool(ok)}

@app.post("/dim", dependencies=[Depends(require_api_key)])
def api_dim(body: Dict[str, Any]):
    dev = pick(body.get("devEui"), DEV_EUI_DEF)
    fpt = int(pick(body.get("fPort"), FPORT_DEF))
    addr= pick(body.get("addrHex"), ADDR_DEF)
    pct = int(body.get("percent", 100))
    if not (0 <= pct <= 100): raise HTTPException(422, "percent must be 0..100")
    if not gw_conn: raise HTTPException(503, "Gateway not connected")
    ok = send_raw(dev, fpt, shuncom_dim(addr, pct), f"DIM {pct}%")
    return {"ok": bool(ok), "percent": pct}

def start_tcp_server():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        s.bind((HOST, PORT))
        s.listen(2)
        print(f"[TCP] listening on 0.0.0.0:{PORT}")
        while True:
            conn, addr = s.accept()
            threading.Thread(target=handle_gateway, args=(conn, addr), daemon=True).start()

if __name__ == "__main__":
    threading.Thread(target=start_tcp_server, daemon=True).start()
    print(f"[HTTP] listening on {HTTP_HOST}:{HTTP_PORT}")
    uvicorn.run(app, host=HTTP_HOST, port=HTTP_PORT, log_level="info")
