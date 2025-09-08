# fake_gw.py — จำลองเกตเวย์ Four-Faith ต่อ TCP :5000 แล้วพิมพ์เฟรม downlink ที่ได้รับ
import socket, struct, json, base64

HOST, PORT = "127.0.0.1", 5000

def recv_exact(s, n):
    buf = b""
    while len(buf) < n:
        chunk = s.recv(n - len(buf))
        if not chunk:
            raise SystemExit("connection closed")
        buf += chunk
    return buf

print("[FAKE-GW] connecting to", (HOST, PORT))
s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
s.connect((HOST, PORT))
print("[FAKE-GW] connected")

# วนรอรับเฟรม downlink จาก server -> แกะ header FE 01 / len / type / rand / body(JSON)
while True:
    hdr = recv_exact(s, 2)
    if hdr != b"\xFE\x01":
        # ข้ามสิ่งที่ไม่ใช่เฟรมมาตรฐาน
        continue
    ln  = struct.unpack(">H", recv_exact(s, 2))[0]
    typ = recv_exact(s, 1)     # 1 byte
    _r  = recv_exact(s, 2)     # 2 bytes
    body= recv_exact(s, ln)
    try:
        js = json.loads(body.decode())
    except Exception:
        js = {"raw_hex": body.hex()}

    print(f"[FAKE-GW] RX type={typ.hex()} json={js}")
    if "data" in js:
        raw = base64.b64decode(js["data"])
        print("[FAKE-GW] raw payload:", raw.hex())
