#!/usr/bin/env python3
"""
PCAP to NIDS Feature Extractor
================================
Mengkonversi file PCAP ke fitur yang digunakan model NIDS XGBoost
berdasarkan dataset UNSW-NB15.

Fitur yang diekstrak:
  - sbytes     : Source bytes (total byte dari sumber)
  - rate       : Transfer rate (packet/detik)
  - sttl       : Source TTL
  - sload      : Source bits per second
  - dload      : Destination bits per second
  - synack     : Waktu antara SYN dan SYN-ACK (TCP handshake)
  - smean      : Mean ukuran payload source
  - dmean      : Mean ukuran payload destination
  - ct_state_ttl : Count state berdasarkan TTL
  - ct_srv_dst   : Count koneksi per service ke destination yang sama

Penggunaan:
  python pcap_to_nids_features.py input.pcap
  python pcap_to_nids_features.py input.pcap -o output.csv
  python pcap_to_nids_features.py input.pcap --predict model.pkl
"""

import argparse
import sys
import warnings
from collections import defaultdict
from pathlib import Path

import numpy as np
import pandas as pd

warnings.filterwarnings("ignore")

try:
    from scapy.all import IP, TCP, UDP, rdpcap
    from scapy.layers.inet import ICMP
except ImportError:
    print("[ERROR] scapy tidak ditemukan. Install dengan: pip install scapy")
    sys.exit(1)


# ─────────────────────────────────────────────────────────────────────────────
# HELPER FUNCTIONS
# ─────────────────────────────────────────────────────────────────────────────

def get_proto_number(pkt):
    """Kembalikan nomor protokol dari paket."""
    if pkt.haslayer(TCP):
        return 6
    elif pkt.haslayer(UDP):
        return 17
    elif pkt.haslayer(ICMP):
        return 1
    return 0


def get_tcp_flags(pkt):
    """Kembalikan string flag TCP (SYN, ACK, FIN, RST, PSH, URG)."""
    if not pkt.haslayer(TCP):
        return ""
    flags = pkt[TCP].flags
    flag_str = ""
    if flags & 0x02:  # SYN
        flag_str += "S"
    if flags & 0x10:  # ACK
        flag_str += "A"
    if flags & 0x01:  # FIN
        flag_str += "F"
    if flags & 0x04:  # RST
        flag_str += "R"
    if flags & 0x08:  # PSH
        flag_str += "P"
    if flags & 0x20:  # URG
        flag_str += "U"
    return flag_str


def get_connection_state(flags_src, flags_dst):
    """
    Tentukan state koneksi berdasarkan kombinasi flag TCP.
    Sesuai dengan UNSW-NB15 state classification.
    """
    has_syn_src = "S" in flags_src
    has_ack_src = "A" in flags_src
    has_fin_src = "F" in flags_src
    has_rst_src = "R" in flags_src
    has_syn_dst = "S" in flags_dst
    has_ack_dst = "A" in flags_dst
    has_rst_dst = "R" in flags_dst

    if has_rst_src or has_rst_dst:
        return "RST"
    if has_fin_src and has_ack_dst:
        return "FIN"
    if has_syn_src and has_syn_dst and has_ack_src:
        return "CON"      # established
    if has_syn_src and has_ack_dst:
        return "ACC"      # accepted/handshake
    if has_syn_src and not has_ack_dst:
        return "INT"      # initiated (no response)
    if not has_syn_src and has_ack_src:
        return "EST"      # mid-stream
    return "OTH"


def ttl_to_state_code(sttl, dttl):
    """
    ct_state_ttl: encode kombinasi (state, sttl_range, dttl_range) ke integer.
    Berdasarkan logika UNSW-NB15 toolchain (argus).
    Nilai tipikal TTL: 32, 64, 128, 255
    """
    def ttl_range(ttl):
        if ttl <= 0:
            return 0
        elif ttl <= 32:
            return 1
        elif ttl <= 64:
            return 2
        elif ttl <= 128:
            return 3
        else:
            return 4

    sr = ttl_range(sttl)
    dr = ttl_range(dttl)
    return sr * 5 + dr  # encode as single integer (0–24)


# ─────────────────────────────────────────────────────────────────────────────
# PCAP PARSER
# ─────────────────────────────────────────────────────────────────────────────

class PCAPParser:
    """Membaca PCAP dan mengelompokkan paket ke dalam flow (koneksi)."""

    def __init__(self, pcap_path: str):
        self.pcap_path = pcap_path
        self.flows: dict = defaultdict(list)

    def _flow_key(self, pkt):
        """
        Buat flow key 5-tuple: (src_ip, dst_ip, src_port, dst_port, proto).
        Normalised agar A→B dan B→A masuk flow yang sama.
        """
        if not pkt.haslayer(IP):
            return None

        src_ip = pkt[IP].src
        dst_ip = pkt[IP].dst
        proto  = get_proto_number(pkt)

        src_port = dst_port = 0
        if pkt.haslayer(TCP):
            src_port = pkt[TCP].sport
            dst_port = pkt[TCP].dport
        elif pkt.haslayer(UDP):
            src_port = pkt[UDP].sport
            dst_port = pkt[UDP].dport

        # Normalise direction (kecil → besar supaya bi-directional gabung)
        key_fwd = (src_ip, dst_ip, src_port, dst_port, proto)
        key_rev = (dst_ip, src_ip, dst_port, src_port, proto)
        return min(key_fwd, key_rev), key_fwd

    def parse(self):
        """Baca PCAP dan kembalikan dict flow."""
        print(f"[*] Membaca PCAP: {self.pcap_path}")
        try:
            packets = rdpcap(self.pcap_path)
        except Exception as e:
            print(f"[ERROR] Gagal membaca PCAP: {e}")
            sys.exit(1)

        print(f"[*] Total paket: {len(packets)}")

        for pkt in packets:
            result = self._flow_key(pkt)
            if result is None:
                continue
            norm_key, fwd_key = result
            self.flows[norm_key].append((pkt, fwd_key, norm_key))

        print(f"[*] Total flow terdeteksi: {len(self.flows)}")
        return self.flows


# ─────────────────────────────────────────────────────────────────────────────
# FEATURE EXTRACTOR
# ─────────────────────────────────────────────────────────────────────────────

class FeatureExtractor:
    """
    Mengekstrak 10 fitur NIDS dari setiap flow:
      sbytes, rate, sttl, sload, dload, synack,
      smean, dmean, ct_state_ttl, ct_srv_dst
    """

    def __init__(self, flows: dict):
        self.flows    = flows
        self.records  = []

    # ── Per-flow extraction ────────────────────────────────────────────────

    def _extract_flow(self, norm_key, pkt_list):
        src_ip, dst_ip, src_port, dst_port, proto = norm_key

        # Pisah paket berdasarkan arah (src → dst  vs  dst → src)
        fwd_pkts, rev_pkts = [], []
        for pkt, fwd_key, _ in pkt_list:
            if fwd_key == norm_key:
                fwd_pkts.append(pkt)
            else:
                rev_pkts.append(pkt)

        # Urutkan berdasarkan timestamp
        all_pkts = sorted(pkt_list, key=lambda x: float(x[0].time))
        fwd_pkts = sorted(fwd_pkts, key=lambda x: float(x.time))
        rev_pkts = sorted(rev_pkts, key=lambda x: float(x.time))

        # ── Timestamps ──────────────────────────────────────────────────────
        start_time = float(all_pkts[0][0].time)
        end_time   = float(all_pkts[-1][0].time)
        duration   = max(end_time - start_time, 1e-6)  # hindari div-by-zero

        # ── Byte counts ─────────────────────────────────────────────────────
        def payload_size(pkt):
            if pkt.haslayer(TCP):
                return len(pkt[TCP].payload)
            elif pkt.haslayer(UDP):
                return len(pkt[UDP].payload)
            return 0

        sbytes = sum(len(p[IP]) for p in fwd_pkts if p.haslayer(IP))
        dbytes = sum(len(p[IP]) for p in rev_pkts if p.haslayer(IP))

        # ── Rate (packet/s) ─────────────────────────────────────────────────
        total_pkts = len(all_pkts)
        rate = total_pkts / duration

        # ── TTL ─────────────────────────────────────────────────────────────
        sttl_values = [p[IP].ttl for p in fwd_pkts if p.haslayer(IP)]
        dttl_values = [p[IP].ttl for p in rev_pkts if p.haslayer(IP)]
        sttl = int(np.mean(sttl_values)) if sttl_values else 0
        dttl = int(np.mean(dttl_values)) if dttl_values else 0

        # ── Load (bits/s) ───────────────────────────────────────────────────
        sload = (sbytes * 8) / duration
        dload = (dbytes * 8) / duration

        # ── SYN-ACK time (TCP handshake latency) ────────────────────────────
        synack = 0.0
        if proto == 6:  # TCP only
            syn_time    = None
            synack_time = None
            for pkt, fwd_key, _ in all_pkts:
                if not pkt.haslayer(TCP):
                    continue
                flags = get_tcp_flags(pkt)
                t = float(pkt.time)
                if "S" in flags and "A" not in flags and syn_time is None:
                    syn_time = t
                elif "S" in flags and "A" in flags and syn_time is not None:
                    synack_time = t
                    break
            if syn_time is not None and synack_time is not None:
                synack = max(synack_time - syn_time, 0.0)

        # ── Mean payload size ────────────────────────────────────────────────
        s_payloads = [payload_size(p) for p in fwd_pkts]
        d_payloads = [payload_size(p) for p in rev_pkts]
        smean = float(np.mean(s_payloads)) if s_payloads else 0.0
        dmean = float(np.mean(d_payloads)) if d_payloads else 0.0

        # ── ct_state_ttl ─────────────────────────────────────────────────────
        ct_state_ttl = ttl_to_state_code(sttl, dttl)

        return {
            "_src_ip":   src_ip,
            "_dst_ip":   dst_ip,
            "_src_port": src_port,
            "_dst_port": dst_port,
            "_proto":    proto,
            "_duration": round(duration, 6),
            "sbytes":       sbytes,
            "rate":         round(rate, 4),
            "sttl":         sttl,
            "sload":        round(sload, 4),
            "dload":        round(dload, 4),
            "synack":       round(synack, 6),
            "smean":        round(smean, 4),
            "dmean":        round(dmean, 4),
            "ct_state_ttl": ct_state_ttl,
            # ct_srv_dst diisi setelah semua flow diproses (lihat _compute_ct_srv_dst)
            "ct_srv_dst":   0,
        }

    # ── ct_srv_dst (post-processing) ────────────────────────────────────────

    @staticmethod
    def _compute_ct_srv_dst(df: pd.DataFrame) -> pd.Series:
        """
        ct_srv_dst = jumlah koneksi dengan service (dst_port + proto) yang sama
        menuju dst_ip yang sama dalam seluruh capture.
        Menggunakan window global (bukan sliding window seperti argus).
        """
        counts = df.groupby(["_dst_ip", "_dst_port", "_proto"])["_dst_ip"] \
                   .transform("count")
        return counts.astype(int)

    # ── Main extraction loop ─────────────────────────────────────────────────

    def extract(self) -> pd.DataFrame:
        print("[*] Mengekstrak fitur dari setiap flow...")
        for norm_key, pkt_list in self.flows.items():
            record = self._extract_flow(norm_key, pkt_list)
            self.records.append(record)

        df = pd.DataFrame(self.records)
        if df.empty:
            print("[WARN] Tidak ada flow yang berhasil diekstrak.")
            return df

        df["ct_srv_dst"] = self._compute_ct_srv_dst(df)

        print(f"[*] Berhasil mengekstrak {len(df)} flow.\n")
        return df


# ─────────────────────────────────────────────────────────────────────────────
# MODEL PREDICTION (opsional)
# ─────────────────────────────────────────────────────────────────────────────

FEATURE_COLS = [
    "sbytes", "rate", "sttl", "sload", "dload",
    "synack", "smean", "dmean", "ct_state_ttl", "ct_srv_dst",
]

LABEL_MAP = {0: "NORMAL", 1: "ATTACK"}


def predict(df: pd.DataFrame, model_path: str) -> pd.DataFrame:
    """Load model XGBoost dan lakukan prediksi."""
    try:
        import pickle
        import xgboost as xgb
    except ImportError:
        print("[ERROR] xgboost / pickle tidak tersedia.")
        return df

    print(f"[*] Memuat model dari: {model_path}")
    with open(model_path, "rb") as f:
        model = pickle.load(f)

    X = df[FEATURE_COLS].fillna(0)
    preds   = model.predict(X)
    probas  = model.predict_proba(X)[:, 1] if hasattr(model, "predict_proba") else None

    df = df.copy()
    df["prediction"] = [LABEL_MAP.get(int(p), str(p)) for p in preds]
    if probas is not None:
        df["attack_probability"] = np.round(probas, 4)

    n_attack = (df["prediction"] == "ATTACK").sum()
    n_total  = len(df)
    print(f"[*] Hasil prediksi: {n_attack}/{n_total} flow terdeteksi sebagai ATTACK "
          f"({n_attack/n_total*100:.1f}%)\n")
    return df


# ─────────────────────────────────────────────────────────────────────────────
# CLI
# ─────────────────────────────────────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser(
        description="Konversi PCAP → fitur NIDS XGBoost (UNSW-NB15)",
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument("pcap", help="Path ke file PCAP")
    parser.add_argument(
        "-o", "--output",
        default=None,
        help="Path output CSV (default: <nama_pcap>_features.csv)",
    )
    parser.add_argument(
        "--predict",
        metavar="MODEL_PKL",
        default=None,
        help="(Opsional) Path ke model XGBoost (.pkl) untuk langsung prediksi",
    )
    parser.add_argument(
        "--no-meta",
        action="store_true",
        help="Sembunyikan kolom meta (_src_ip, _dst_ip, dst.) dari output CSV",
    )
    args = parser.parse_args()

    # ── Validasi input ───────────────────────────────────────────────────────
    pcap_path = Path(args.pcap)
    if not pcap_path.exists():
        print(f"[ERROR] File tidak ditemukan: {pcap_path}")
        sys.exit(1)

    # ── Output path ─────────────────────────────────────────────────────────
    out_path = args.output or pcap_path.with_suffix("").name + "_features.csv"

    # ── Proses ──────────────────────────────────────────────────────────────
    parser_obj = PCAPParser(str(pcap_path))
    flows = parser_obj.parse()

    extractor = FeatureExtractor(flows)
    df = extractor.extract()

    if df.empty:
        print("[ERROR] Tidak ada fitur yang diekstrak. Periksa file PCAP.")
        sys.exit(1)

    # ── Prediksi opsional ────────────────────────────────────────────────────
    if args.predict:
        df = predict(df, args.predict)

    # ── Simpan CSV ──────────────────────────────────────────────────────────
    if args.no_meta:
        meta_cols = [c for c in df.columns if c.startswith("_")]
        save_df = df.drop(columns=meta_cols)
    else:
        save_df = df

    save_df.to_csv(out_path, index=False)
    print(f"[✓] Fitur disimpan ke: {out_path}")

    # ── Preview ─────────────────────────────────────────────────────────────
    print("\n── Preview 5 baris pertama ──")
    pd.set_option("display.max_columns", 20)
    pd.set_option("display.width", 200)
    print(save_df[FEATURE_COLS].head())
    print(f"\nShape: {save_df.shape[0]} baris × {save_df.shape[1]} kolom")

    # ── Statistik fitur ─────────────────────────────────────────────────────
    print("\n── Statistik fitur ──")
    print(save_df[FEATURE_COLS].describe().round(2).to_string())


if __name__ == "__main__":
    main()