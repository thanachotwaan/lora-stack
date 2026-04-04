import socket, struct, json, os, base64, threading, time
from typing import Optional, Dict, Any
from fastapi import FastAPI, HTTPException, Header, Depends
from fastapi.middleware.cors import CORSMiddleware
import uvicorn, requests

# ===== ENV =====
HOST = "0.0.0.0"                     # TCP for GW
PORT = 5000
HTTP_HOST = os.getenv("HTTP_HOST", "127.0.0.1")  # HTTP for API (internal only)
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

# ===== GW TCP handling (multi-gateway) =====
gw_conns: Dict[str, socket.socket] = {}   # gateway_id -> socket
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

def extract_gateway_id(js: dict) -> Optional[str]:
    """ดึง gateway ID จาก RX frame"""
    gateways = js.get("gateways", [])
    if gateways and isinstance(gateways, list):
        return gateways[0].get("gatewayID")
    return js.get("gatewayID")

def handle_gateway(conn: socket.socket, addr):
    global _last_rx_at, _last_rx
    print(f"[GW connected] {addr}")
    gw_id = None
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

            # ดึง gateway ID จาก frame แล้วลงทะเบียน connection
            detected_id = extract_gateway_id(js)
            if detected_id and detected_id != gw_id:
                gw_id = detected_id
                with gw_lock:
                    gw_conns[gw_id] = conn
                print(f"[GW registered] {gw_id} from {addr}")

            _last_rx = {"type": typ.hex(), "body": js, "gateway_id": gw_id}
            _last_rx_at = time.time()
            print(f"[RX type={typ.hex()} gw={gw_id}] {js}")
            forward_to_api({"type": typ.hex(), "body": js, "rx_at": _last_rx_at, "gateway_id": gw_id})
    finally:
        print(f"[GW disconnected] {addr} gw={gw_id}")
        with gw_lock:
            if gw_id and gw_conns.get(gw_id) is conn:
                del gw_conns[gw_id]
        conn.close()

def send_raw(dev_eui: str, fport: int, raw: bytes, note: str, gateway_id: Optional[str] = None):
    global _last_tx_at, _last_tx
    frame = make_downlink(dev_eui, raw, confirmed=True, fport=fport)
    with gw_lock:
        if gateway_id:
            # ส่งผ่าน Gateway ที่ระบุ
            conn = gw_conns.get(gateway_id)
            if not conn:
                print(f"[TX ERROR] Gateway {gateway_id} not connected")
                return False
        elif gw_conns:
            # ไม่ระบุ Gateway → ส่งผ่านตัวแรกที่เจอ
            gateway_id, conn = next(iter(gw_conns.items()))
        else:
            print("ยังไม่มีการเชื่อมต่อจากเกตเวย์")
            return False
        try:
            conn.sendall(frame)
        except (BrokenPipeError, ConnectionResetError, OSError) as e:
            print(f"[TX ERROR] Gateway {gateway_id} connection lost: {e}")
            if gateway_id in gw_conns:
                del gw_conns[gateway_id]
            return False
    _last_tx = {"note": note, "fPort": fport, "b64": base64.b64encode(raw).decode(), "devEui": dev_eui, "gateway_id": gateway_id}
    _last_tx_at = time.time()
    print(f"[TX gw={gateway_id}] {note} fPort={fport} devEui={dev_eui}")
    return True

# ===== FastAPI =====
app = FastAPI(title="LoRa Adapter", version="2.0.0")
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
    with gw_lock:
        connected = list(gw_conns.keys())
    return {"ok": True, "gateways_connected": len(connected), "gateway_ids": connected}

@app.get("/status", dependencies=[Depends(require_api_key)])
def status():
    with gw_lock:
        connected = list(gw_conns.keys())
    return {"gateways_connected": connected,
            "last_rx": _last_rx, "last_rx_at": _last_rx_at,
            "last_tx": _last_tx, "last_tx_at": _last_tx_at}

def pick(v, default): return v if v not in (None, "") else default

@app.post("/on", dependencies=[Depends(require_api_key)])
def api_on(body: Dict[str, Any]):
    dev = pick(body.get("devEui"), DEV_EUI_DEF)
    fpt = int(pick(body.get("fPort"), FPORT_DEF))
    addr= pick(body.get("addrHex"), ADDR_DEF)
    gw  = body.get("gatewayId")
    if not gw_conns: raise HTTPException(503, "No gateway connected")
    ok = send_raw(dev, fpt, shuncom_on(addr), "ON", gateway_id=gw)
    return {"ok": bool(ok)}

@app.post("/off", dependencies=[Depends(require_api_key)])
def api_off(body: Dict[str, Any]):
    dev = pick(body.get("devEui"), DEV_EUI_DEF)
    fpt = int(pick(body.get("fPort"), FPORT_DEF))
    addr= pick(body.get("addrHex"), ADDR_DEF)
    gw  = body.get("gatewayId")
    if not gw_conns: raise HTTPException(503, "No gateway connected")
    ok = send_raw(dev, fpt, shuncom_off(addr), "OFF", gateway_id=gw)
    return {"ok": bool(ok)}

@app.post("/dim", dependencies=[Depends(require_api_key)])
def api_dim(body: Dict[str, Any]):
    dev = pick(body.get("devEui"), DEV_EUI_DEF)
    fpt = int(pick(body.get("fPort"), FPORT_DEF))
    addr= pick(body.get("addrHex"), ADDR_DEF)
    gw  = body.get("gatewayId")
    pct = int(body.get("percent", 100))
    if not (0 <= pct <= 100): raise HTTPException(422, "percent must be 0..100")
    if not gw_conns: raise HTTPException(503, "No gateway connected")
    ok = send_raw(dev, fpt, shuncom_dim(addr, pct), f"DIM {pct}%", gateway_id=gw)
    return {"ok": bool(ok), "percent": pct}

def start_tcp_server():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        s.bind((HOST, PORT))
        s.listen(10)
        print(f"[TCP] listening on 0.0.0.0:{PORT} (multi-gateway)")
        while True:
            conn, addr = s.accept()
            threading.Thread(target=handle_gateway, args=(conn, addr), daemon=True).start()

if __name__ == "__main__":
    threading.Thread(target=start_tcp_server, daemon=True).start()
    print(f"[HTTP] listening on {HTTP_HOST}:{HTTP_PORT}")
    uvicorn.run(app, host=HTTP_HOST, port=HTTP_PORT, log_level="info")
