#!/usr/bin/env python3
"""
NIDS PCAP → JSON Exporter
==========================
Membaca file PCAP, menjalankan model NIDS XGBoost (model_v2_pseudo.pkl +
UNSW_NB15_training-set.csv), lalu mengekspor hasilnya ke JSON yang siap
di-INSERT ke database Supabase sesuai skema implementation_plan.md.

Output JSON berisi tiga key:
  {
    "meta"           : informasi run (pcap, model, timestamp, summary),
    "packets"        : list record → tabel `packets`,
    "alerts"         : list record → tabel `alerts`,
    "threat_sources" : list record → tabel `threat_sources`
  }

Semua field UUID di-generate di Python agar bisa langsung dipakai
sebagai foreign key antara packets → alerts tanpa round-trip ke DB.

Penggunaan:
  python nids_export.py \\
      --pcap    traffic.pcap \\
      --bundle  model_v2_pseudo.pkl \\
      --unsw    UNSW_NB15_training-set.csv \\
      --output  hasil.json

  python nids_export.py \\
      --pcap    traffic.pcap \\
      --bundle  model_v2_pseudo.pkl \\
      --unsw    UNSW_NB15_training-set.csv \\
      --output  hasil.json \\
      --threshold 0.65 \\
      --pretty

Dependensi:
  pip install scapy xgboost scikit-learn imbalanced-learn pandas numpy geoip2
"""

import argparse
import json
import math
import pickle
import sys
import uuid
import warnings
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.preprocessing import LabelEncoder, QuantileTransformer

warnings.filterwarnings("ignore")

try:
    from xgboost import XGBClassifier
except ImportError:
    print("[ERROR] xgboost tidak ditemukan. Install: pip install xgboost")
    sys.exit(1)

# ═══════════════════════════════════════════════════════════════════════════════
# KONSTANTA — harus sinkron dengan nids_full.py
# ═══════════════════════════════════════════════════════════════════════════════

FEATURES = [
    "sbytes", "rate", "sttl", "sload", "dload",
    "synack", "smean", "dmean", "ct_state_ttl", "ct_srv_dst",
]

CLIP_LIMITS = {
    "sload":      1e8,
    "dload":      1e8,
    "rate":       1e5,
    "ct_srv_dst": 500,
    "sbytes":     1e7,
}

# Whitelist IP untuk menghindari false positive pada fitur Reconnaissance/Scanning
WHITELIST_IPS = {
    "192.168.1.1",    # Contoh MikroTik/Gateway
    "10.0.0.50",      # Contoh Scanner internal / NOC
    "127.0.0.1"       # Localhost
}

# Mapping attack_cat → severity (implementation_plan: probability-based,
# tapi di sini kita gabungkan dengan kategori untuk hasil lebih presisi)
CAT_SEVERITY_MAP = {
    "DoS":            "critical",
    "DDoS":           "critical",
    "Backdoor":       "critical",
    "Shellcode":      "critical",
    "Worms":          "critical",
    "Exploits":       "high",
    "Reconnaissance": "low",
    "Brute Force":    "medium",
    "Fuzzers":        "medium",
    "Generic":        "medium",
    "Ping Flood":     "low",
    "Analysis":       "low",
    "Normal":         "low",
}

# Severity dari attack_probability (fallback jika attack_cat tidak ada)
def probability_to_severity(prob: float) -> str:
    """Sesuai implementation_plan.md severity mapping."""
    if prob >= 0.95: return "critical"
    if prob >= 0.80: return "high"
    if prob >= 0.60: return "medium"
    return "low"

# Mapping protocol number → string
PROTO_MAP = {6: "TCP", 17: "UDP", 1: "ICMP", 0: "OTHER"}

# Label UNSW-NB15
LABEL_CANDIDATES    = ["label", "Label", "attack_cat", "class", "Class"]
CAT_COL_CANDIDATES  = ["attack_cat", "attack_category", "Attack_cat"]


# ═══════════════════════════════════════════════════════════════════════════════
# MODUL 1 — EKSTRAKSI FITUR DARI PCAP (identik dengan nids_full.py)
# ═══════════════════════════════════════════════════════════════════════════════

def _get_proto(pkt, TCP, UDP, ICMP):
    if pkt.haslayer(TCP):  return 6
    if pkt.haslayer(UDP):  return 17
    if pkt.haslayer(ICMP): return 1
    return 0

def _get_tcp_flags(pkt, TCP) -> str:
    if not pkt.haslayer(TCP): return ""
    f = pkt[TCP].flags
    return (
        ("S" if f & 0x02 else "") + ("A" if f & 0x10 else "") +
        ("F" if f & 0x01 else "") + ("R" if f & 0x04 else "") +
        ("P" if f & 0x08 else "") + ("U" if f & 0x20 else "")
    )

def _payload_size(pkt, TCP, UDP) -> int:
    if pkt.haslayer(TCP): return len(pkt[TCP].payload)
    if pkt.haslayer(UDP): return len(pkt[UDP].payload)
    return 0

def _ttl_range(ttl: int) -> int:
    if ttl <= 0:   return 0
    if ttl <= 32:  return 1
    if ttl <= 64:  return 2
    if ttl <= 128: return 3
    return 4


def pcap_to_features(pcap_path: str) -> pd.DataFrame:
    """
    Baca PCAP → DataFrame fitur per flow (5-tuple).
    Kolom tambahan: _src_ip, _dst_ip, _src_port, _dst_port, _proto_num,
                    _proto_str, _tcp_flags, _first_ts, _last_ts, _duration
    """
    try:
        from scapy.all import rdpcap, IP, TCP, UDP
        from scapy.layers.inet import ICMP
    except ImportError:
        print("[ERROR] scapy tidak ditemukan: pip install scapy")
        sys.exit(1)

    print(f"  [pcap] Membaca {pcap_path} ...")
    try:
        packets = rdpcap(pcap_path)
    except Exception as e:
        print(f"  [pcap] ERROR: {e}")
        sys.exit(1)

    print(f"  [pcap] Total paket: {len(packets)}")
    flows = defaultdict(list)

    for pkt in packets:
        if not pkt.haslayer(IP): continue
        proto  = _get_proto(pkt, TCP, UDP, ICMP)
        src_ip = pkt[IP].src
        dst_ip = pkt[IP].dst
        sp = pkt[TCP].sport if proto == 6 else (pkt[UDP].sport if proto == 17 else 0)
        dp = pkt[TCP].dport if proto == 6 else (pkt[UDP].dport if proto == 17 else 0)
        norm_key = min((src_ip, dst_ip, sp, dp, proto),
                       (dst_ip, src_ip, dp, sp, proto))
        fwd_key  = (src_ip, dst_ip, sp, dp, proto)
        flows[norm_key].append((pkt, fwd_key))

    records = []
    for norm_key, pkt_list in flows.items():
        src_ip, dst_ip, src_port, dst_port, proto = norm_key

        fwd_pkts  = [p for p, fk in pkt_list if fk == norm_key]
        rev_pkts  = [p for p, fk in pkt_list if fk != norm_key]
        all_sorted = sorted([p for p, _ in pkt_list], key=lambda x: float(x.time))

        if not all_sorted: continue

        first_ts = float(all_sorted[0].time)
        last_ts  = float(all_sorted[-1].time)
        duration = max(last_ts - first_ts, 1e-6)

        sbytes = sum(len(p[IP]) for p in fwd_pkts if p.haslayer(IP))
        dbytes = sum(len(p[IP]) for p in rev_pkts if p.haslayer(IP))
        rate   = len(all_sorted) / duration

        sttl_vals = [p[IP].ttl for p in fwd_pkts if p.haslayer(IP)]
        dttl_vals = [p[IP].ttl for p in rev_pkts if p.haslayer(IP)]
        sttl = int(np.mean(sttl_vals)) if sttl_vals else 0
        dttl = int(np.mean(dttl_vals)) if dttl_vals else 0
        sload = (sbytes * 8) / duration
        dload = (dbytes * 8) / duration

        # TCP flags (gabungan semua paket)
        all_flags_set = set()
        for p, _ in pkt_list:
            fl = _get_tcp_flags(p, TCP)
            if fl: all_flags_set.update(list(fl))
        tcp_flags_str = "".join(sorted(all_flags_set)) if all_flags_set else None

        # SYN-ACK latency
        synack = 0.0
        if proto == 6:
            syn_t = synack_t = None
            for p, _ in sorted(pkt_list, key=lambda x: float(x[0].time)):
                fl = _get_tcp_flags(p, TCP)
                t  = float(p.time)
                if "S" in fl and "A" not in fl and syn_t is None:
                    syn_t = t
                elif "S" in fl and "A" in fl and syn_t is not None:
                    synack_t = t; break
            if syn_t is not None and synack_t is not None:
                synack = max(synack_t - syn_t, 0.0)

        sp_sizes = [_payload_size(p, TCP, UDP) for p in fwd_pkts]
        dp_sizes = [_payload_size(p, TCP, UDP) for p in rev_pkts]
        smean = float(np.mean(sp_sizes)) if sp_sizes else 0.0
        dmean = float(np.mean(dp_sizes)) if dp_sizes else 0.0
        ct_state_ttl = _ttl_range(sttl) * 5 + _ttl_range(dttl)

        # Total packet size untuk kolom `size` di packets table
        total_size = sbytes + dbytes

        records.append({
            # Metadata flow (untuk JSON output, tidak masuk FEATURES)
            "_src_ip":    src_ip,
            "_dst_ip":    dst_ip,
            "_src_port":  int(src_port),
            "_dst_port":  int(dst_port),
            "_proto_num": int(proto),
            "_proto_str": PROTO_MAP.get(proto, "OTHER"),
            "_tcp_flags": tcp_flags_str,
            "_first_ts":  first_ts,
            "_last_ts":   last_ts,
            "_duration":  round(duration, 6),
            "_size":      int(total_size),
            # UNSW-NB15 features
            "sbytes":       int(sbytes),
            "rate":         round(rate, 4),
            "sttl":         int(sttl),
            "sload":        round(sload, 4),
            "dload":        round(dload, 4),
            "synack":       round(synack, 6),
            "smean":        round(smean, 4),
            "dmean":        round(dmean, 4),
            "ct_state_ttl": int(ct_state_ttl),
            "ct_srv_dst":   0,  # dihitung setelah semua flow
        })

    df = pd.DataFrame(records)
    if df.empty:
        print("  [pcap] WARN: Tidak ada flow yang berhasil diekstrak.")
        return df

    # ct_srv_dst — sliding window 100
    ct_result = []
    for i, row in df.iterrows():
        start  = max(0, i - 100)
        subset = df.iloc[start:i + 1]
        count  = subset[
            (subset["_dst_ip"]   == row["_dst_ip"]) &
            (subset["_dst_port"] == row["_dst_port"]) &
            (subset["_proto_num"] == row["_proto_num"])
        ].shape[0]
        ct_result.append(int(count))
    df["ct_srv_dst"] = ct_result

    print(f"  [pcap] {len(df)} flow berhasil diekstrak.")
    return df


# ═══════════════════════════════════════════════════════════════════════════════
# MODUL 2 — LOAD BUNDLE DAN UNSW-NB15
# ═══════════════════════════════════════════════════════════════════════════════

def load_bundle(bundle_path: str) -> dict:
    """Load model bundle dari nids_full.py (.pkl)."""
    print(f"  [bundle] Memuat {bundle_path} ...")
    with open(bundle_path, "rb") as f:
        obj = pickle.load(f)

    # Dukung format lama (XGBClassifier langsung)
    if isinstance(obj, XGBClassifier):
        print("  [bundle] Format lama (XGBClassifier) — tanpa scaler & cat_model.")
        return {"model": obj, "scaler": None, "cat_model": None,
                "label_encoder": None, "features": FEATURES}

    bundle = obj
    has_cat = bundle.get("cat_model") is not None
    cats    = list(bundle["label_encoder"].classes_) if has_cat else []
    print(f"  [bundle] Binary model    : OK")
    print(f"  [bundle] Kategori model  : {'OK — ' + str(cats) if has_cat else 'tidak ada'}")
    return bundle


def load_unsw_attack_cats(csv_path: str) -> dict:
    """
    Baca UNSW-NB15 CSV dan kembalikan mapping:
      attack_cat → { avg_probability, description }
    untuk dipakai sebagai enrichment pada output JSON.
    Ringan — hanya baca kolom yang dibutuhkan.
    """
    print(f"  [unsw] Membaca {csv_path} ...")
    df = pd.read_csv(csv_path, low_memory=False)
    df.columns = [c.strip().lower() for c in df.columns]

    cat_col = None
    for c in CAT_COL_CANDIDATES:
        if c.lower() in df.columns:
            cat_col = c.lower(); break

    if cat_col is None:
        print("  [unsw] WARN: Kolom attack_cat tidak ditemukan — deskripsi attack tidak tersedia.")
        return {}

    cats = df[cat_col].dropna().unique()
    print(f"  [unsw] Kategori attack ditemukan: {list(cats)}")
    return {str(c): True for c in cats if str(c).lower() not in ["normal", ""]}


# ═══════════════════════════════════════════════════════════════════════════════
# MODUL 3 — PREDIKSI
# ═══════════════════════════════════════════════════════════════════════════════

def run_prediction(df: pd.DataFrame, bundle: dict,
                   threshold: float = 0.5) -> pd.DataFrame:
    """
    Jalankan prediksi binary + kategori pada DataFrame fitur.
    Menambahkan kolom: prediction, attack_probability, attack_cat, cat_confidence
    """
    model         = bundle["model"]
    scaler        = bundle.get("scaler")
    cat_model     = bundle.get("cat_model")
    label_encoder = bundle.get("label_encoder")

    # Clip fitur ekstrem
    df_proc = df[FEATURES].fillna(0).copy()
    for col, limit in CLIP_LIMITS.items():
        if col in df_proc.columns:
            df_proc[col] = df_proc[col].clip(upper=limit)

    # Transform (jika scaler ada)
    if scaler is not None:
        X = scaler.transform(df_proc)
    else:
        X = df_proc.values

    X_df = pd.DataFrame(X, columns=FEATURES)

    # Prediksi binary
    proba = model.predict_proba(X_df)[:, 1]
    preds = (proba >= threshold).astype(int)

    result = df.copy()
    result["prediction"]         = np.where(preds == 1, "ATTACK", "NORMAL")
    result["attack_probability"] = np.round(proba, 4)
    result["attack_cat"]         = "-"
    result["cat_confidence"]     = None

    # Prediksi kategori (hanya untuk ATTACK)
    if cat_model is not None and label_encoder is not None:
        attack_mask = preds == 1
        if attack_mask.sum() > 0:
            cat_proba  = cat_model.predict_proba(X_df[attack_mask])
            cat_preds  = cat_model.predict(X_df[attack_mask])
            cat_labels = label_encoder.inverse_transform(cat_preds)
            cat_confs  = np.round(cat_proba.max(axis=1), 4)
            result.loc[attack_mask, "attack_cat"]     = cat_labels
            result.loc[attack_mask, "cat_confidence"] = cat_confs

    n_attack = (result["prediction"] == "ATTACK").sum()
    print(f"  [predict] Threshold      : {threshold}")
    print(f"  [predict] Total flow     : {len(result)}")
    print(f"  [predict] ATTACK         : {n_attack} ({n_attack/len(result)*100:.1f}%)")
    print(f"  [predict] NORMAL         : {len(result) - n_attack}")
    if n_attack > 0:
        cat_counts = result[result["prediction"] == "ATTACK"]["attack_cat"].value_counts()
        print(f"  [predict] Distribusi kategori:")
        for cat, cnt in cat_counts.items():
            print(f"           {cat:<22} : {cnt}")

    return result


# ═══════════════════════════════════════════════════════════════════════════════
# MODUL 3B — RULE-BASED HEURISTIC DETECTION
# ═══════════════════════════════════════════════════════════════════════════════
# XGBoost ML model hanya mendeteksi kategori dari UNSW-NB15 (DoS, Exploits,
# Fuzzers, Reconnaissance, dll). Modul ini menambahkan deteksi rule-based
# untuk kategori yang TIDAK ADA di training data (Brute Force, Ping Flood)
# serta memperkuat deteksi Reconnaissance dan Fuzzers.
# ═══════════════════════════════════════════════════════════════════════════════

# Port-port yang umum dipakai untuk autentikasi / login
AUTH_PORTS = {22, 23, 21, 25, 110, 143, 445, 3306, 5432, 3389, 8080, 80, 443, 2222, 8443}


def detect_brute_force(df: pd.DataFrame) -> pd.DataFrame:
    """
    Deteksi brute force berdasarkan pola:
    - Banyak flow ke port autentikasi yang sama dari IP yang sama
    - Payload kecil (rata-rata smean < 500) = upaya login berulang
    """
    if df.empty:
        return df

    count = 0
    grouped = df.groupby(["_src_ip", "_dst_ip", "_dst_port"])

    for (src_ip, dst_ip, dst_port), group in grouped:
        # Hanya cek port autentikasi
        try:
            port_val = int(dst_port)
        except (TypeError, ValueError):
            continue
        if port_val not in AUTH_PORTS:
            continue

        # Butuh minimal 5 flow ke port yang sama
        if len(group) < 5:
            continue

        # Rata-rata payload harus kecil (login attempts)
        avg_smean = group["smean"].fillna(0).mean()
        if avg_smean >= 500:
            continue

        # Set sebagai Brute Force
        idx = group.index
        df.loc[idx, "attack_cat"] = "Brute Force"
        df.loc[idx, "prediction"] = "ATTACK"
        df.loc[idx, "attack_probability"] = df.loc[idx, "attack_probability"].fillna(0).clip(lower=0.75)
        count += len(idx)

    print(f"  [heuristic] Brute Force  : {count} flow terdeteksi")
    return df


def detect_ping_flood(df: pd.DataFrame) -> pd.DataFrame:
    """
    Deteksi ICMP Ping Flood berdasarkan:
    - Protocol ICMP (proto_num == 1)
    - Rate tinggi (> 50 pkt/s) ATAU total bytes besar (> 10000)
    """
    if df.empty:
        return df

    count = 0
    icmp_mask = df["_proto_num"] == 1
    icmp_idx = df[icmp_mask].index

    for idx in icmp_idx:
        rate_val = float(df.at[idx, "rate"]) if pd.notna(df.at[idx, "rate"]) else 0.0
        sbytes_val = float(df.at[idx, "sbytes"]) if pd.notna(df.at[idx, "sbytes"]) else 0.0

        if rate_val > 50 or sbytes_val > 10000:
            existing_prob = float(df.at[idx, "attack_probability"]) if pd.notna(df.at[idx, "attack_probability"]) else 0.0
            new_prob = min(0.95, max(existing_prob, rate_val / 200.0 + 0.5))

            df.at[idx, "attack_cat"] = "Ping Flood"
            df.at[idx, "prediction"] = "ATTACK"
            df.at[idx, "attack_probability"] = round(new_prob, 4)
            count += 1

    print(f"  [heuristic] Ping Flood   : {count} flow terdeteksi")
    return df


def detect_reconnaissance(df: pd.DataFrame) -> pd.DataFrame:
    """
    Deteksi Reconnaissance (port scanning & ping sweep) berdasarkan:
    - Horizontal scan: satu src_ip menghubungi banyak port unik
    - Vertical scan: satu (src_ip, dst_port) menghubungi banyak IP unik
    Hanya meng-upgrade flow yang saat ini masih NORMAL, mengecualikan whitelist,
    dan mensyaratkan durasi waktu/rate tinggi.
    """
    if df.empty:
        return df

    count = 0
    whitelist_mask = df["_src_ip"].isin(WHITELIST_IPS)

    # --- Horizontal scan: banyak port dari satu source ---
    for src_ip, group in df[~whitelist_mask].groupby("_src_ip"):
        unique_ports = group["_dst_port"].nunique()
        if unique_ports >= 15:
            time_span = group["_last_ts"].max() - group["_first_ts"].min()
            time_span = max(time_span, 1.0) # minimal 1 detik
            scan_rate = len(group) / time_span
            
            # Harus ada rate tinggi agar terhitung scan
            if scan_rate >= 5.0:
                normal_mask = group["prediction"] == "NORMAL"
                normal_idx = group[normal_mask].index
                if len(normal_idx) > 0:
                    existing_probs = df.loc[normal_idx, "attack_probability"].fillna(0)
                    new_prob = min(0.90, 0.5 + unique_ports * 0.01)
                    df.loc[normal_idx, "attack_cat"] = "Reconnaissance"
                    df.loc[normal_idx, "prediction"] = "ATTACK"
                    df.loc[normal_idx, "attack_probability"] = existing_probs.clip(lower=new_prob)
                    count += len(normal_idx)

    # --- Vertical scan & Ping Sweep: satu (src_ip, dst_port, proto) → banyak dst_ip ---
    for (src_ip, dst_port, proto), group in df[~whitelist_mask].groupby(["_src_ip", "_dst_port", "_proto_num"]):
        unique_dst_ips = group["_dst_ip"].nunique()
        if unique_dst_ips >= 10:
            time_span = group["_last_ts"].max() - group["_first_ts"].min()
            time_span = max(time_span, 1.0)
            scan_rate = len(group) / time_span

            # Jika ICMP (proto=1), ini ping sweep. Jika bukan, ini vertical scan.
            # Keduanya mensyaratkan rate tinggi.
            if scan_rate >= 5.0:
                normal_mask = group["prediction"] == "NORMAL"
                normal_idx = group[normal_mask].index
                if len(normal_idx) > 0:
                    existing_probs = df.loc[normal_idx, "attack_probability"].fillna(0)
                    new_prob = min(0.90, 0.5 + unique_dst_ips * 0.01)
                    df.loc[normal_idx, "attack_cat"] = "Reconnaissance"
                    df.loc[normal_idx, "prediction"] = "ATTACK"
                    df.loc[normal_idx, "attack_probability"] = existing_probs.clip(lower=new_prob)
                    count += len(normal_idx)

    print(f"  [heuristic] Reconnaissance: {count} flow terdeteksi")
    return df


def enhance_fuzzers(df: pd.DataFrame) -> pd.DataFrame:
    """
    Deteksi Fuzzers berdasarkan pola:
    - Banyak flow (>= 5) ke target yang sama
    - Variasi payload tinggi (coefficient of variation smean > 0.5)
    - Durasi pendek (avg < 2.0 detik)
    Hanya meng-upgrade flow yang saat ini masih NORMAL.
    """
    if df.empty:
        return df

    count = 0
    grouped = df.groupby(["_src_ip", "_dst_ip", "_dst_port"])

    for (src_ip, dst_ip, dst_port), group in grouped:
        if len(group) < 5:
            continue

        smean_vals = group["smean"].fillna(0)
        smean_mean = smean_vals.mean()
        smean_std = smean_vals.std()

        # Hindari division by zero
        if smean_mean == 0:
            continue

        cv = smean_std / smean_mean  # coefficient of variation
        if cv <= 0.5:
            continue

        # Cek durasi rata-rata pendek
        avg_duration = group["_duration"].fillna(0).mean()
        if avg_duration >= 2.0:
            continue

        # Hanya ubah flow yang masih NORMAL
        normal_mask = group["prediction"] == "NORMAL"
        normal_idx = group[normal_mask].index
        if len(normal_idx) > 0:
            df.loc[normal_idx, "attack_cat"] = "Fuzzers"
            df.loc[normal_idx, "prediction"] = "ATTACK"
            df.loc[normal_idx, "attack_probability"] = df.loc[normal_idx, "attack_probability"].fillna(0).clip(lower=0.70)
            count += len(normal_idx)

    print(f"  [heuristic] Fuzzers      : {count} flow terdeteksi")
    return df


def run_heuristic_detection(df: pd.DataFrame) -> pd.DataFrame:
    """
    Jalankan semua rule-based heuristic detection.
    Dipanggil SETELAH prediksi ML (run_prediction) untuk memperkaya hasil.
    """
    print("  [heuristic] Running rule-based detection ...")
    n_before = (df["prediction"] == "ATTACK").sum()

    df = detect_brute_force(df)
    df = detect_ping_flood(df)
    df = detect_reconnaissance(df)
    df = enhance_fuzzers(df)

    n_after = (df["prediction"] == "ATTACK").sum()
    n_new = n_after - n_before
    print(f"  [heuristic] Rule-based detection menambahkan {n_new} flow ATTACK baru.")

    # Print summary of new categories
    if n_new > 0:
        heuristic_cats = ["Brute Force", "Ping Flood", "Reconnaissance", "Fuzzers"]
        for cat in heuristic_cats:
            cat_count = (df["attack_cat"] == cat).sum()
            if cat_count > 0:
                print(f"           {cat:<22} : {cat_count}")

    return df


# ═══════════════════════════════════════════════════════════════════════════════
# MODUL 4 — GEOLOCATION (best-effort)
# ═══════════════════════════════════════════════════════════════════════════════

# Cache sederhana untuk menghindari lookup berulang IP yang sama
_geo_cache: dict = {}

def _is_private_ip(ip: str) -> bool:
    """Cek apakah IP adalah private / loopback / link-local."""
    import ipaddress
    try:
        addr = ipaddress.ip_address(ip)
        return addr.is_private or addr.is_loopback or addr.is_link_local or \
               addr.is_multicast or addr.is_unspecified
    except ValueError:
        return True


def geolocate_ip(ip: str, reader=None) -> dict:
    """
    Kembalikan info geolokasi untuk IP.
    Jika geoip2 reader tersedia → pakai MaxMind GeoLite2-City.
    Jika tidak → kembalikan placeholder agar JSON tetap valid.
    """
    if ip in _geo_cache:
        return _geo_cache[ip]

    default = {
        "country": "Unknown",
        "country_code": "XX",
        "city": None,
        "latitude": 0.0,
        "longitude": 0.0,
    }

    if _is_private_ip(ip):
        result = {**default, "country": "Private Network", "country_code": "LO"}
        _geo_cache[ip] = result
        return result

    if reader is not None:
        try:
            resp = reader.city(ip)
            result = {
                "country":      resp.country.name or "Unknown",
                "country_code": resp.country.iso_code or "XX",
                "city":         resp.city.name,
                "latitude":     float(resp.location.latitude or 0),
                "longitude":    float(resp.location.longitude or 0),
            }
            _geo_cache[ip] = result
            return result
        except Exception:
            pass

    _geo_cache[ip] = default
    return default


def open_geoip_reader(mmdb_path: str = None):
    """Buka MaxMind GeoLite2 reader jika file .mmdb tersedia."""
    if mmdb_path is None:
        # Cari di lokasi umum
        candidates = [
            Path("/usr/share/GeoIP/GeoLite2-City.mmdb"),
            Path("GeoLite2-City.mmdb"),
            Path("geoip/GeoLite2-City.mmdb"),
        ]
        for p in candidates:
            if p.exists():
                mmdb_path = str(p)
                break

    if mmdb_path and Path(mmdb_path).exists():
        try:
            import geoip2.database
            reader = geoip2.database.Reader(mmdb_path)
            print(f"  [geo] GeoIP database dimuat: {mmdb_path}")
            return reader
        except Exception as e:
            print(f"  [geo] WARN: Gagal load GeoIP ({e}) — geolokasi akan kosong.")
    else:
        print("  [geo] GeoLite2-City.mmdb tidak ditemukan — "
              "geolokasi tidak tersedia.")
        print("  [geo] Download gratis di: https://dev.maxmind.com/geoip/geolite2-free-geolocation-data")
    return None


# ═══════════════════════════════════════════════════════════════════════════════
# MODUL 5 — BUILDER: PACKETS RECORDS
# ═══════════════════════════════════════════════════════════════════════════════

def build_packets(df: pd.DataFrame, capture_time: str) -> list[dict]:
    """
    Konversi setiap baris DataFrame → record untuk tabel `packets`.

    Schema (sesuai implementation_plan.md):
      id, timestamp, protocol, sourceIp, sourcePort,
      destIp, destPort, size, flags, status,
      isAnomaly, features, prediction, predictionScore
    """
    records = []
    for _, row in df.iterrows():
        is_attack = row["prediction"] == "ATTACK"
        prob      = float(row["attack_probability"])

        # Status: flagged jika attack, allowed jika normal
        if is_attack and prob >= 0.80:
            status = "blocked"
        elif is_attack:
            status = "flagged"
        else:
            status = "allowed"

        # Bangun dict fitur UNSW-NB15 untuk kolom `features` (jsonb)
        feat_dict = {f: _safe_float(row.get(f, 0)) for f in FEATURES}
        if row.get("attack_cat") and row["attack_cat"] != "-":
            feat_dict["attack_cat"]      = str(row["attack_cat"])
            feat_dict["cat_confidence"]  = _safe_float(row.get("cat_confidence"))

        record = {
            "id":              str(uuid.uuid4()),
            "timestamp":       capture_time,
            "protocol":        str(row.get("_proto_str", "OTHER")),
            "sourceIp":        str(row.get("_src_ip", "")),
            "sourcePort":      _safe_int(row.get("_src_port")),
            "destIp":          str(row.get("_dst_ip", "")),
            "destPort":        _safe_int(row.get("_dst_port")),
            "size":            _safe_int(row.get("_size", 0)),
            "flags":           row.get("_tcp_flags") or None,
            "status":          status,
            "isAnomaly":       bool(is_attack),
            "features":        feat_dict,
            "prediction":      str(row["prediction"]),
            "predictionScore": round(prob, 4),
        }
        records.append(record)

    return records


# ═══════════════════════════════════════════════════════════════════════════════
# MODUL 6 — BUILDER: ALERTS RECORDS
# ═══════════════════════════════════════════════════════════════════════════════

# Mapping attack_cat → tipe alert yang deskriptif (untuk kolom `type` di alerts)
CAT_TYPE_MAP = {
    "DoS":            "DoS Attack",
    "DDoS":           "DDoS Attack",
    "Reconnaissance": "Port Scanning / Reconnaissance",
    "Exploits":       "Exploit Attempt",
    "Fuzzers":        "Fuzzing Attack",
    "Backdoor":       "Backdoor / C2 Activity",
    "Shellcode":      "Shellcode Injection",
    "Worms":          "Worm / Self-propagating Malware",
    "Generic":        "Generic Attack",
    "Analysis":       "Network Analysis / Probing",
    "Brute Force":    "Brute Force Attack",
    "Ping Flood":     "ICMP Ping Flood",
}


def build_alerts(df: pd.DataFrame, packet_records: list[dict],
                 capture_time: str) -> list[dict]:
    """
    Buat record alerts dari flow yang diprediksi ATTACK.

    Satu alert per unique (sourceIp, destIp, attack_cat) untuk menghindari
    banjir alert dari flow yang sama. Probability tertinggi dari group dipakai.

    Schema (sesuai implementation_plan.md):
      id, type, severity, sourceIp, sourcePort, destIp, destPort,
      protocol, ruleTriggered, description, aiConfidence,
      status, acknowledgedBy, acknowledgedAt, resolvedAt,
      rawData, createdAt
    """
    attack_df = df[df["prediction"] == "ATTACK"].copy()
    if attack_df.empty:
        return []

    # Buat referensi packet_id per baris (sama index)
    packet_id_map = {
        i: packet_records[i]["id"]
        for i in range(len(df))
        if packet_records[i]["isAnomaly"]
    }

    alerts = []
    # Group: (sourceIp, destIp, destPort, attack_cat) → ambil probability max
    group_keys = ["_src_ip", "_dst_ip", "_dst_port", "attack_cat"]
    for group_vals, group_df in attack_df.groupby(group_keys, dropna=False):
        src_ip, dst_ip, dst_port, attack_cat = group_vals

        # Probability tertinggi dalam group
        best_row  = group_df.loc[group_df["attack_probability"].idxmax()]
        max_prob  = float(best_row["attack_probability"])
        cat_conf  = float(best_row["cat_confidence"]) if best_row.get("cat_confidence") is not None else None

        # Severity — gabungkan probability + kategori
        sev_from_prob = probability_to_severity(max_prob)
        sev_from_cat  = CAT_SEVERITY_MAP.get(str(attack_cat), None)
        # Ambil yang lebih tinggi
        sev_rank = {"critical": 4, "high": 3, "medium": 2, "low": 1}
        if sev_from_cat:
            severity = max(sev_from_prob, sev_from_cat,
                           key=lambda s: sev_rank.get(s, 0))
        else:
            severity = sev_from_prob

        # Tipe alert
        alert_type = CAT_TYPE_MAP.get(str(attack_cat), "ML-Detected Anomaly")
        if attack_cat == "-" or not attack_cat:
            alert_type = "ML-Detected Network Anomaly"

        # Deskripsi
        n_flows = len(group_df)
        description = (
            f"{alert_type} terdeteksi dari {src_ip} → {dst_ip}:{dst_port}. "
            f"{n_flows} flow mencurigakan | "
            f"Confidence: {max_prob:.1%}"
        )
        if cat_conf is not None:
            description += f" | Kategori confidence: {cat_conf:.1%}"

        # rawData — kumpulkan packet IDs yang terlibat
        involved_packet_ids = [
            packet_records[idx]["id"]
            for idx in group_df.index
            if idx in packet_id_map
        ]

        raw_data = {
            "packetIds":      involved_packet_ids[:20],  # max 20 agar tidak bloat
            "totalFlows":     n_flows,
            "maxProbability": round(max_prob, 4),
            "attackCategory": str(attack_cat) if attack_cat != "-" else None,
            "catConfidence":  round(cat_conf, 4) if cat_conf is not None else None,
            "sourcePort":     _safe_int(best_row.get("_src_port")),
            "protocol":       str(best_row.get("_proto_str", "OTHER")),
            "features": {f: _safe_float(best_row.get(f, 0)) for f in FEATURES},
        }

        alert = {
            "id":              str(uuid.uuid4()),
            "type":            alert_type,
            "severity":        severity,
            "sourceIp":        str(src_ip),
            "sourcePort":      _safe_int(best_row.get("_src_port")),
            "destIp":          str(dst_ip),
            "destPort":        _safe_int(dst_port),
            "protocol":        str(best_row.get("_proto_str", "OTHER")),
            "ruleTriggered":   "XGBoost ML",
            "description":     description,
            "aiConfidence":    round(max_prob, 4),
            "status":          "new",
            "acknowledgedBy":  None,
            "acknowledgedAt":  None,
            "resolvedAt":      None,
            "rawData":         raw_data,
            "createdAt":       capture_time,
        }
        alerts.append(alert)

    return alerts


# ═══════════════════════════════════════════════════════════════════════════════
# MODUL 7 — BUILDER: THREAT SOURCES RECORDS
# ═══════════════════════════════════════════════════════════════════════════════

def build_threat_sources(df: pd.DataFrame, geo_reader,
                         capture_time: str) -> list[dict]:
    """
    Buat record threat_sources dari IP sumber yang terdeteksi ATTACK.
    Satu record per unique sourceIp — hitung attackCount dari flow.

    Schema (sesuai implementation_plan.md):
      id, ipAddress, country, countryCode, city, latitude, longitude,
      attackType, severity, attackCount, status, lastSeenAt, createdAt
    """
    attack_df = df[df["prediction"] == "ATTACK"].copy()
    if attack_df.empty:
        return []

    records = []
    for src_ip, grp in attack_df.groupby("_src_ip"):
        if not src_ip or str(src_ip) in ("", "0.0.0.0"):
            continue

        geo  = geolocate_ip(str(src_ip), geo_reader)
        best = grp.loc[grp["attack_probability"].idxmax()]
        prob = float(best["attack_probability"])
        cat  = str(best.get("attack_cat", "-"))

        attack_type = CAT_TYPE_MAP.get(cat, "ML-Detected Attack") \
                      if cat != "-" else "ML-Detected Attack"
        severity    = CAT_SEVERITY_MAP.get(cat, probability_to_severity(prob))
        sev_rank    = {"critical": 4, "high": 3, "medium": 2, "low": 1}
        severity    = max(severity, probability_to_severity(prob),
                          key=lambda s: sev_rank.get(s, 0))

        records.append({
            "id":           str(uuid.uuid4()),
            "ipAddress":    str(src_ip),
            "country":      geo["country"],
            "countryCode":  geo["country_code"],
            "city":         geo["city"],
            "latitude":     geo["latitude"],
            "longitude":    geo["longitude"],
            "attackType":   attack_type,
            "severity":     severity,
            "attackCount":  int(len(grp)),
            "status":       "active",
            "lastSeenAt":   capture_time,
            "createdAt":    capture_time,
        })

    return records


# ═══════════════════════════════════════════════════════════════════════════════
# MODUL 8 — BUILDER: META
# ═══════════════════════════════════════════════════════════════════════════════

def build_meta(pcap_path: str, bundle_path: str, unsw_path: str,
               threshold: float, df: pd.DataFrame,
               packet_records: list, alert_records: list,
               threat_records: list) -> dict:
    """Bangun objek meta untuk header JSON output."""
    n_attack = int((df["prediction"] == "ATTACK").sum())
    n_normal = int((df["prediction"] == "NORMAL").sum())

    # Distribusi severity alert
    sev_dist = defaultdict(int)
    for a in alert_records:
        sev_dist[a["severity"]] += 1

    # Distribusi kategori attack
    cat_dist = defaultdict(int)
    for _, row in df[df["prediction"] == "ATTACK"].iterrows():
        cat = str(row.get("attack_cat", "-"))
        cat_dist[cat] += 1

    return {
        "exportedAt":       datetime.now(timezone.utc).isoformat(),
        "pcapFile":         Path(pcap_path).name,
        "modelBundle":      Path(bundle_path).name,
        "unswDataset":      Path(unsw_path).name if unsw_path else None,
        "threshold":        threshold,
        "summary": {
            "totalFlows":         len(df),
            "attackFlows":        n_attack,
            "normalFlows":        n_normal,
            "attackRate":         round(n_attack / max(len(df), 1), 4),
            "packetsExported":    len(packet_records),
            "alertsCreated":      len(alert_records),
            "threatSourcesFound": len(threat_records),
            "severityDistribution": dict(sev_dist),
            "attackCategoryDistribution": dict(cat_dist),
        },
    }


# ═══════════════════════════════════════════════════════════════════════════════
# HELPERS
# ═══════════════════════════════════════════════════════════════════════════════

from typing import Optional

def _safe_float(val) -> Optional[float]:
    """Konversi ke float, None jika NaN/Inf."""
    try:
        f = float(val)
        if math.isnan(f) or math.isinf(f):
            return None
        return round(f, 6)
    except (TypeError, ValueError):
        return None

def _safe_int(val) -> Optional[int]:
    """Konversi ke int, None jika tidak valid."""
    try:
        return int(val)
    except (TypeError, ValueError):
        return None

def _json_serializer(obj):
    """Custom JSON serializer untuk tipe non-standar."""
    if isinstance(obj, (np.integer,)):   return int(obj)
    if isinstance(obj, (np.floating,)):  return float(obj)
    if isinstance(obj, (np.ndarray,)):   return obj.tolist()
    if isinstance(obj, (np.bool_,)):     return bool(obj)
    raise TypeError(f"Object of type {type(obj)} is not JSON serializable")


# ═══════════════════════════════════════════════════════════════════════════════
# MAIN PIPELINE
# ═══════════════════════════════════════════════════════════════════════════════

def run(pcap_path: str, bundle_path: str, unsw_path: str,
        output_path: str, threshold: float, pretty: bool,
        mmdb_path: str = None, export_only_attacks: bool = False):

    SEP = "=" * 60
    print(f"\n{SEP}")
    print("  NIDS PCAP → JSON Exporter")
    print(SEP)

    # Timestamp capture (pakai waktu sekarang sebagai proxy)
    capture_time = datetime.now(timezone.utc).isoformat()

    # ── Step 1: Load model bundle ───────────────────────────────────────────
    print("\n[1/7] Load model bundle ...")
    bundle = load_bundle(bundle_path)

    # ── Step 2: Load UNSW-NB15 (untuk enrichment info saja) ────────────────
    print("\n[2/7] Load UNSW-NB15 ...")
    if unsw_path:
        known_cats = load_unsw_attack_cats(unsw_path)
    else:
        known_cats = {}
        print("  [unsw] Dilewati (--unsw tidak diberikan).")

    # ── Step 3: Ekstrak fitur dari PCAP ────────────────────────────────────
    print("\n[3/7] Ekstrak fitur dari PCAP ...")
    df = pcap_to_features(pcap_path)
    if df.empty:
        print("[ERROR] Tidak ada flow yang diekstrak. Periksa file PCAP.")
        sys.exit(1)

    # ── Step 4: Prediksi ───────────────────────────────────────────────────
    print("\n[4/7] Menjalankan prediksi model ...")
    df_result = run_prediction(df, bundle, threshold=threshold)

    # ── Step 5: Rule-based heuristic detection ─────────────────────────
    print("\n[5/7] Rule-based heuristic detection ...")
    df_result = run_heuristic_detection(df_result)

    # ── Step 5: Geolocation ────────────────────────────────────────────────
    print("\n[6/7] Geolokasi IP ...")
    geo_reader = open_geoip_reader(mmdb_path)

    # ── Step 6: Build JSON records ─────────────────────────────────────────
    print("\n[7/7] Membangun JSON records ...")

    # Pilih df yang akan diekspor
    export_df = df_result[df_result["prediction"] == "ATTACK"].copy() \
                if export_only_attacks else df_result

    packet_records = build_packets(export_df, capture_time)
    print(f"  [packets]       : {len(packet_records)} records")

    alert_records  = build_alerts(df_result, packet_records, capture_time)
    print(f"  [alerts]        : {len(alert_records)} records")

    threat_records = build_threat_sources(df_result, geo_reader, capture_time)
    print(f"  [threat_sources]: {len(threat_records)} records")

    meta = build_meta(pcap_path, bundle_path, unsw_path, threshold,
                      df_result, packet_records, alert_records, threat_records)

    # ── Susun output JSON ──────────────────────────────────────────────────
    output = {
        "meta":           meta,
        "packets":        packet_records,
        "alerts":         alert_records,
        "threat_sources": threat_records,
    }

    out_path = Path(output_path)
    indent   = 2 if pretty else None
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(output, f, indent=indent, default=_json_serializer,
                  ensure_ascii=False)

    size_kb = out_path.stat().st_size / 1024
    print(f"\n{SEP}")
    print(f"  SELESAI — output disimpan ke: {out_path}")
    print(f"  Ukuran file : {size_kb:.1f} KB")
    print(f"  Packets     : {len(packet_records)}")
    print(f"  Alerts      : {len(alert_records)}")
    print(f"  Threats     : {len(threat_records)}")
    print(f"\n  Ringkasan:")
    print(f"    Attack flows : {meta['summary']['attackFlows']}/{meta['summary']['totalFlows']} "
          f"({meta['summary']['attackRate']:.1%})")
    sev = meta["summary"]["severityDistribution"]
    if sev:
        for s in ["critical", "high", "medium", "low"]:
            if s in sev:
                print(f"    {s:<10} : {sev[s]} alert(s)")
    print(SEP)

    if geo_reader:
        geo_reader.close()


# ═══════════════════════════════════════════════════════════════════════════════
# CLI
# ═══════════════════════════════════════════════════════════════════════════════

def main():
    parser = argparse.ArgumentParser(
        prog        = "nids_export.py",
        description = "NIDS PCAP → JSON untuk Supabase (packets, alerts, threat_sources)",
        formatter_class = argparse.RawDescriptionHelpFormatter,
        epilog = """
Contoh:
  # Dasar
  python nids_export.py \\
      --pcap    traffic.pcap \\
      --bundle  model_v2_pseudo.pkl \\
      --unsw    UNSW_NB15_training-set.csv \\
      --output  hasil.json

  # Dengan pretty-print dan threshold ketat
  python nids_export.py \\
      --pcap      traffic.pcap \\
      --bundle    model_v2_pseudo.pkl \\
      --unsw      UNSW_NB15_training-set.csv \\
      --output    hasil.json \\
      --threshold 0.70 \\
      --pretty

  # Dengan GeoLite2 database untuk geolokasi IP
  python nids_export.py \\
      --pcap    traffic.pcap \\
      --bundle  model_v2_pseudo.pkl \\
      --unsw    UNSW_NB15_training-set.csv \\
      --output  hasil.json \\
      --mmdb    GeoLite2-City.mmdb \\
      --pretty

  # Export hanya flow ATTACK (lebih kecil ukurannya)
  python nids_export.py \\
      --pcap           traffic.pcap \\
      --bundle         model_v2_pseudo.pkl \\
      --unsw           UNSW_NB15_training-set.csv \\
      --output         hasil.json \\
      --attacks-only \\
      --pretty
        """
    )
    parser.add_argument("--pcap",    required=True,
                        help="Path ke file PCAP yang akan dianalisis")
    parser.add_argument("--bundle",  required=True,
                        help="Path ke model bundle .pkl (output dari nids_full.py train)")
    parser.add_argument("--unsw",    default=None,
                        help="Path ke UNSW_NB15_training-set.csv (untuk enrichment info)")
    parser.add_argument("--output",  default="nids_output.json",
                        help="Path output JSON (default: nids_output.json)")
    parser.add_argument("--threshold", type=float, default=0.5,
                        help="Threshold probabilitas untuk ATTACK (default: 0.5)")
    parser.add_argument("--pretty",  action="store_true",
                        help="Pretty-print JSON (indent=2, lebih mudah dibaca)")
    parser.add_argument("--mmdb",    default=None,
                        help="Path ke GeoLite2-City.mmdb untuk geolokasi IP "
                             "(opsional — download gratis di maxmind.com)")
    parser.add_argument("--attacks-only", action="store_true",
                        help="Hanya export flow ATTACK ke packets[] "
                             "(normal tetap dianalisis tapi tidak diekspor)")

    args = parser.parse_args()

    # Validasi file input
    for label, path in [("--pcap", args.pcap), ("--bundle", args.bundle)]:
        if not Path(path).exists():
            print(f"[ERROR] {label}: file tidak ditemukan: {path}")
            sys.exit(1)
    if args.unsw and not Path(args.unsw).exists():
        print(f"[WARN] --unsw: file tidak ditemukan: {args.unsw} — dilewati.")
        args.unsw = None

    run(
        pcap_path          = args.pcap,
        bundle_path        = args.bundle,
        unsw_path          = args.unsw,
        output_path        = args.output,
        threshold          = args.threshold,
        pretty             = args.pretty,
        mmdb_path          = args.mmdb,
        export_only_attacks = args.attacks_only,
    )


if __name__ == "__main__":
    main()