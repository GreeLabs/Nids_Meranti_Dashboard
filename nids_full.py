#!/usr/bin/env python3
"""
NIDS Semi-supervised Pipeline — Full Version
=============================================
Menggabungkan dua strategi secara berurutan:

  Fase 1 — Domain Adaptation
    • ATTACK  dari UNSW-NB15 (labeled, terpercaya sebagai anchor)
    • NORMAL  dari traffic jaringan aslimu (dari PCAP, semua berlabel 0)
    • QuantileTransformer menyelaraskan distribusi kedua sumber
    • SMOTE menyeimbangkan class, XGBoost di-retrain / fine-tuned

  Fase 2 — Pseudo Labeling Loop (opsional, dijalankan setelah Fase 1)
    • Model Fase 1 memberi pseudo-label ke traffic asli yang unlabeled
    • Flow dengan confidence >= threshold diambil, sisanya dibuang
    • Gabungkan pseudo-label + anchor UNSW, retrain lagi
    • Ulangi N iterasi — tiap putaran model makin paham distribusi lokal

Output: satu .pkl bundle berisi { model, scaler, features }
  → bisa langsung dipakai untuk prediksi PCAP baru

Dependensi:
  pip install scapy xgboost scikit-learn imbalanced-learn pandas numpy

Penggunaan:
  # Fase 1 saja (domain adaptation)
  python nids_full.py train \\
      --unsw   UNSW_NB15_training-set.csv \\
      --pcap   traffic_normal.pcap \\
      --model  model_lama.pkl \\
      --output model_v2.pkl

  # Fase 1 + Fase 2 (domain adaptation + pseudo labeling)
  python nids_full.py train \\
      --unsw      UNSW_NB15_training-set.csv \\
      --pcap      traffic_normal.pcap \\
      --model     model_lama.pkl \\
      --pseudo    \\
      --iterations 3 \\
      --threshold  0.92 \\
      --output    model_v2_pseudo.pkl

  # Prediksi PCAP baru dengan model yang sudah ada
  python nids_full.py predict \\
      --bundle model_v2_pseudo.pkl \\
      --pcap   traffic_baru.pcap \\
      --output hasil_prediksi.csv
"""

import argparse
import pickle
import sys
import warnings
from collections import defaultdict
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.metrics import (average_precision_score, classification_report,
                              confusion_matrix, roc_auc_score)
from sklearn.model_selection import StratifiedKFold, cross_val_score
from sklearn.preprocessing import QuantileTransformer
from sklearn.preprocessing import LabelEncoder
from imblearn.over_sampling import SMOTE
from xgboost import XGBClassifier

warnings.filterwarnings("ignore")

# ═══════════════════════════════════════════════════════════════════════════════
# KONSTANTA GLOBAL
# ═══════════════════════════════════════════════════════════════════════════════

FEATURES = [
    "sbytes", "rate", "sttl", "sload", "dload",
    "synack", "smean", "dmean", "ct_state_ttl", "ct_srv_dst",
]

# Nilai ekstrem yang di-clip sebelum normalisasi
# (mencegah outlier traffic modern merusak distribusi training)
CLIP_LIMITS = {
    "sload":      1e8,
    "dload":      1e8,
    "rate":       1e5,
    "ct_srv_dst": 500,
    "sbytes":     1e7,
}

# Nama kolom label yang mungkin ada di berbagai versi UNSW-NB15
LABEL_CANDIDATES = ["label", "Label", "attack_cat", "class", "Class"]

# Nama kolom kategori serangan di UNSW-NB15
CAT_COL_CANDIDATES = ["attack_cat", "attack_category", "Attack_cat"]

# Hyperparameter XGBoost default
XGB_PARAMS = dict(
    n_estimators     = 500,
    max_depth        = 6,
    learning_rate    = 0.05,
    subsample        = 0.8,
    colsample_bytree = 0.8,
    min_child_weight = 3,
    gamma            = 0.1,
    reg_alpha        = 0.1,
    reg_lambda       = 1.0,
    eval_metric      = "auc",
    random_state     = 42,
    n_jobs           = -1,
)

SEP  = "=" * 60
SEP2 = "─" * 60


# ═══════════════════════════════════════════════════════════════════════════════
# MODUL 1 — EKSTRAKSI FITUR DARI PCAP
# ═══════════════════════════════════════════════════════════════════════════════

def _get_proto(pkt, TCP, UDP, ICMP):
    if pkt.haslayer(TCP):  return 6
    if pkt.haslayer(UDP):  return 17
    if pkt.haslayer(ICMP): return 1
    return 0

def _get_tcp_flags(pkt, TCP):
    if not pkt.haslayer(TCP): return ""
    f = pkt[TCP].flags
    return (
        ("S" if f & 0x02 else "") +
        ("A" if f & 0x10 else "") +
        ("F" if f & 0x01 else "") +
        ("R" if f & 0x04 else "")
    )

def _payload_size(pkt, TCP, UDP):
    if pkt.haslayer(TCP): return len(pkt[TCP].payload)
    if pkt.haslayer(UDP): return len(pkt[UDP].payload)
    return 0

def _ttl_range(ttl):
    """Encode TTL ke range bucket (0–4) untuk ct_state_ttl."""
    if ttl <= 0:   return 0
    if ttl <= 32:  return 1
    if ttl <= 64:  return 2
    if ttl <= 128: return 3
    return 4


def pcap_to_features(pcap_path: str) -> pd.DataFrame:
    """
    Membaca file PCAP dan mengekstrak 10 fitur NIDS per flow.
    Flow didefinisikan sebagai 5-tuple: (src_ip, dst_ip, sport, dport, proto).
    Koneksi bi-directional digabung dalam satu flow.

    Returns
    -------
    pd.DataFrame  kolom: _dst_ip, _dst_port, _proto + FEATURES
    """
    try:
        from scapy.all import rdpcap, IP, TCP, UDP
        from scapy.layers.inet import ICMP
    except ImportError:
        print("[ERROR] scapy tidak ditemukan. Install: pip install scapy")
        sys.exit(1)

    print(f"  [pcap] Membaca {pcap_path} ...")
    try:
        packets = rdpcap(pcap_path)
    except Exception as e:
        print(f"  [pcap] ERROR: {e}")
        sys.exit(1)

    print(f"  [pcap] Total paket: {len(packets)}")

    # ── Kelompokkan paket ke dalam flow ────────────────────────────────────
    flows = defaultdict(list)
    for pkt in packets:
        if not pkt.haslayer(IP): continue
        proto    = _get_proto(pkt, TCP, UDP, ICMP)
        src_ip   = pkt[IP].src
        dst_ip   = pkt[IP].dst
        sp = pkt[TCP].sport if proto == 6 else (pkt[UDP].sport if proto == 17 else 0)
        dp = pkt[TCP].dport if proto == 6 else (pkt[UDP].dport if proto == 17 else 0)
        # Normalisasi arah agar A→B dan B→A masuk flow yang sama
        norm_key = min((src_ip, dst_ip, sp, dp, proto),
                       (dst_ip, src_ip, dp, sp, proto))
        fwd_key  = (src_ip, dst_ip, sp, dp, proto)
        flows[norm_key].append((pkt, fwd_key))

    # ── Hitung fitur per flow ──────────────────────────────────────────────
    records = []
    for norm_key, pkt_list in flows.items():
        src_ip, dst_ip, src_port, dst_port, proto = norm_key

        fwd_pkts = [p for p, fk in pkt_list if fk == norm_key]
        rev_pkts = [p for p, fk in pkt_list if fk != norm_key]
        all_pkts = sorted([p for p, _ in pkt_list], key=lambda x: float(x.time))

        if not all_pkts:
            continue

        duration = max(
            float(all_pkts[-1].time) - float(all_pkts[0].time), 1e-6
        )

        # Bytes
        sbytes = sum(len(p[IP]) for p in fwd_pkts if p.haslayer(IP))
        dbytes = sum(len(p[IP]) for p in rev_pkts if p.haslayer(IP))

        # Rate (paket/detik)
        rate = len(all_pkts) / duration

        # TTL rata-rata
        sttl_vals = [p[IP].ttl for p in fwd_pkts if p.haslayer(IP)]
        dttl_vals = [p[IP].ttl for p in rev_pkts if p.haslayer(IP)]
        sttl = int(np.mean(sttl_vals)) if sttl_vals else 0
        dttl = int(np.mean(dttl_vals)) if dttl_vals else 0

        # Load (bit/detik)
        sload = (sbytes * 8) / duration
        dload = (dbytes * 8) / duration

        # SYN-ACK latency (TCP handshake)
        synack = 0.0
        if proto == 6:
            syn_t = synack_t = None
            for p, _ in sorted(pkt_list, key=lambda x: float(x[0].time)):
                fl = _get_tcp_flags(p, TCP)
                t  = float(p.time)
                if "S" in fl and "A" not in fl and syn_t is None:
                    syn_t = t
                elif "S" in fl and "A" in fl and syn_t is not None:
                    synack_t = t
                    break
            if syn_t is not None and synack_t is not None:
                synack = max(synack_t - syn_t, 0.0)

        # Mean payload size
        sp_sizes = [_payload_size(p, TCP, UDP) for p in fwd_pkts]
        dp_sizes = [_payload_size(p, TCP, UDP) for p in rev_pkts]
        smean = float(np.mean(sp_sizes)) if sp_sizes else 0.0
        dmean = float(np.mean(dp_sizes)) if dp_sizes else 0.0

        # ct_state_ttl: encode kombinasi TTL range src + dst
        ct_state_ttl = _ttl_range(sttl) * 5 + _ttl_range(dttl)

        records.append({
            "_dst_ip":   dst_ip,
            "_dst_port": dst_port,
            "_proto":    proto,
            "sbytes":       sbytes,
            "rate":         round(rate, 4),
            "sttl":         sttl,
            "sload":        round(sload, 4),
            "dload":        round(dload, 4),
            "synack":       round(synack, 6),
            "smean":        round(smean, 4),
            "dmean":        round(dmean, 4),
            "ct_state_ttl": ct_state_ttl,
            "ct_srv_dst":   0,  # dihitung setelah semua flow terkumpul
        })

    df = pd.DataFrame(records)
    if df.empty:
        print("  [pcap] WARN: Tidak ada flow yang berhasil diekstrak.")
        return df

    # ── ct_srv_dst — sliding window 100 flow terakhir ──────────────────────
    # Menghitung berapa banyak koneksi dengan service (dst_port+proto)
    # yang sama menuju dst_ip yang sama dalam 100 flow terakhir.
    ct_result = []
    for i, row in df.iterrows():
        start  = max(0, i - 100)
        subset = df.iloc[start:i + 1]
        count  = subset[
            (subset["_dst_ip"]   == row["_dst_ip"]) &
            (subset["_dst_port"] == row["_dst_port"]) &
            (subset["_proto"]    == row["_proto"])
        ].shape[0]
        ct_result.append(count)
    df["ct_srv_dst"] = ct_result

    print(f"  [pcap] {len(df)} flow berhasil diekstrak.")
    return df


# ═══════════════════════════════════════════════════════════════════════════════
# MODUL 2 — LOAD DAN PARSE UNSW-NB15
# ═══════════════════════════════════════════════════════════════════════════════

def load_unsw(csv_path: str) -> pd.DataFrame:
    """
    Membaca CSV UNSW-NB15 (Kaggle / official format).
    Mendeteksi kolom label otomatis dan binarisasi ke 0/1.
    Memvalidasi bahwa semua kolom FEATURES tersedia.
    """
    print(f"  [unsw] Membaca {csv_path} ...")
    df = pd.read_csv(csv_path, low_memory=False)
    df.columns = [c.strip().lower() for c in df.columns]

    # Deteksi kolom label
    label_col = None
    for c in LABEL_CANDIDATES:
        if c.lower() in df.columns:
            label_col = c.lower()
            break

    if label_col is None:
        print(f"  [unsw] ERROR: Kolom label tidak ditemukan.")
        print(f"  [unsw] Kolom yang tersedia: {list(df.columns)}")
        print(f"  [unsw] Label yang dicari  : {LABEL_CANDIDATES}")
        sys.exit(1)

    # Binarisasi: 0 = normal, 1 = attack
    if df[label_col].dtype == object:
        df["label"] = (
            df[label_col].str.strip().str.lower() != "normal"
        ).astype(int)
    else:
        df["label"] = (df[label_col] > 0).astype(int)

    # Validasi fitur
    missing = [f for f in FEATURES if f not in df.columns]
    if missing:
        print(f"  [unsw] ERROR: Kolom fitur tidak ada: {missing}")
        print(f"  [unsw] Kolom tersedia: {[c for c in df.columns]}")
        sys.exit(1)

    # Deteksi kolom attack_cat (opsional)
    cat_col = None
    for c in CAT_COL_CANDIDATES:
        if c.lower() in df.columns:
            cat_col = c.lower()
            break

    cols_out = FEATURES + ["label"]
    if cat_col:
        df["attack_cat"] = df[cat_col].astype(str).str.strip()
        cols_out = FEATURES + ["label", "attack_cat"]
        cats = df["attack_cat"].value_counts().to_dict()
        print(f"  [unsw] attack_cat ditemukan: {cat_col}")
        for cat, cnt in cats.items():
            print(f"         {cat:<20} : {cnt:,}")
    else:
        print("  [unsw] WARN: Kolom attack_cat tidak ditemukan — "
              "prediksi kategori tidak tersedia.")

    df_out = df[cols_out].copy()
    df_out[FEATURES] = df_out[FEATURES].apply(
        pd.to_numeric, errors="coerce"
    ).fillna(0)

    n_attack = (df_out["label"] == 1).sum()
    n_normal = (df_out["label"] == 0).sum()
    print(f"  [unsw] {len(df_out)} baris | attack={n_attack:,} | normal={n_normal:,}")
    return df_out


# ═══════════════════════════════════════════════════════════════════════════════
# MODUL 3 — LOAD MODEL LAMA
# ═══════════════════════════════════════════════════════════════════════════════

def load_old_model(model_path: str):
    """
    Load model XGBoost dari file .pkl.
    Mendukung dua format:
      - XGBClassifier langsung
      - bundle dict { 'model': XGBClassifier, ... }
    """
    print(f"  [model] Memuat dari {model_path} ...")
    with open(model_path, "rb") as f:
        obj = pickle.load(f)

    # Jika bundle dict
    if isinstance(obj, dict) and "model" in obj:
        model = obj["model"]
        print("  [model] Format bundle dict terdeteksi.")
    else:
        model = obj

    if not isinstance(model, XGBClassifier):
        print("  [model] WARN: Bukan XGBClassifier — diabaikan sebagai warm-start.")
        return None

    print(f"  [model] OK — n_estimators={model.n_estimators}")
    return model


# ═══════════════════════════════════════════════════════════════════════════════
# MODUL 4 — UTILITAS PREPROCESSING
# ═══════════════════════════════════════════════════════════════════════════════

def clip_features(df: pd.DataFrame) -> pd.DataFrame:
    """Clip nilai ekstrem agar tidak merusak distribusi normalisasi."""
    df = df.copy()
    for col, limit in CLIP_LIMITS.items():
        if col in df.columns:
            df[col] = df[col].clip(upper=limit)
    return df


def fit_scaler(df: pd.DataFrame) -> QuantileTransformer:
    """Fit QuantileTransformer pada DataFrame fitur yang sudah di-clip."""
    qt = QuantileTransformer(
        output_distribution="normal",
        n_quantiles=min(1000, len(df)),
        random_state=42,
    )
    qt.fit(df[FEATURES].fillna(0))
    return qt


def transform_features(df: pd.DataFrame, scaler: QuantileTransformer) -> np.ndarray:
    """Clip + transform fitur menggunakan scaler yang sudah di-fit."""
    df_clipped = clip_features(df[FEATURES].fillna(0))
    return scaler.transform(df_clipped)


def apply_smote(X: np.ndarray, y: np.ndarray) -> tuple:
    """
    Terapkan SMOTE untuk menyeimbangkan class.
    Jika attack terlalu sedikit untuk SMOTE (< 6 sampel), lewati.
    """
    n_attack = (y == 1).sum()
    n_normal = (y == 0).sum()

    if n_attack < 6:
        print(f"  [smote] Terlalu sedikit attack ({n_attack}) → SMOTE dilewati.")
        return X, y

    sm = SMOTE(random_state=42, k_neighbors=min(5, n_attack - 1))
    X_bal, y_bal = sm.fit_resample(X, y)
    print(
        f"  [smote] Setelah SMOTE: {len(X_bal):,} sampel "
        f"| attack={y_bal.sum():,} | normal={(y_bal==0).sum():,}"
    )
    return X_bal, y_bal


# ═══════════════════════════════════════════════════════════════════════════════


# ═══════════════════════════════════════════════════════════════════════════════
# MODUL 5b — TRAINING MODEL KATEGORI SERANGAN (MULTICLASS)
# ═══════════════════════════════════════════════════════════════════════════════

def train_cat_model(
    unsw_df: pd.DataFrame,
    scaler: QuantileTransformer,
) -> tuple:
    """
    Train model XGBoost multiclass untuk prediksi attack_cat.

    Strategi:
      • Hanya dilatih pada baris attack (label==1) dari UNSW-NB15
      • Traffic asli tidak punya label kategori, jadi tidak dipakai di sini
      • Scaler dari Fase 1 dipakai agar fitur konsisten
      • Output: (cat_model, label_encoder) atau (None, None)

    Saat prediksi:
      1. Model binary cek apakah flow adalah ATTACK
      2. Jika ya, model ini menentukan kategorinya (DoS / Recon / dll)
    """
    if "attack_cat" not in unsw_df.columns:
        print("  [cat] Kolom attack_cat tidak ada — model kategori dilewati.")
        return None, None

    attack_df = unsw_df[unsw_df["label"] == 1].copy()
    attack_df = attack_df[
        ~attack_df["attack_cat"].str.lower().isin(["normal", "", "nan", "none"])
    ].dropna(subset=["attack_cat"])

    if len(attack_df) < 10:
        print("  [cat] Sampel attack terlalu sedikit untuk model kategori.")
        return None, None

    cats = attack_df["attack_cat"].value_counts()
    print(f"  [cat] Training model kategori ({len(cats)} kelas):")
    for cat, cnt in cats.items():
        print(f"        {cat:<22} : {cnt:,}")

    # Encode label kategori ke integer
    le = LabelEncoder()
    y_cat = le.fit_transform(attack_df["attack_cat"])

    # Transform fitur pakai scaler Fase 1
    X_cat = transform_features(attack_df, scaler)
    X_df  = pd.DataFrame(X_cat, columns=FEATURES)

    # SMOTE untuk kelas minor (jika memungkinkan)
    min_count = int(cats.min())
    if min_count >= 6 and len(cats) > 1:
        try:
            sm = SMOTE(random_state=42, k_neighbors=min(5, min_count - 1))
            X_bal, y_bal = sm.fit_resample(X_cat, y_cat)
            X_df  = pd.DataFrame(X_bal, columns=FEATURES)
            y_cat = y_bal
            print(f"  [cat] Setelah SMOTE: {len(X_df):,} sampel")
        except Exception as e:
            print(f"  [cat] SMOTE dilewati ({e})")

    cat_model = XGBClassifier(
        n_estimators     = 400,
        max_depth        = 5,
        learning_rate    = 0.05,
        subsample        = 0.8,
        colsample_bytree = 0.8,
        objective        = "multi:softprob",
        num_class        = len(le.classes_),
        eval_metric      = "mlogloss",
        random_state     = 42,
        n_jobs           = -1,
    )
    cat_model.fit(X_df, y_cat, verbose=False)

    # Evaluasi singkat
    y_pred = cat_model.predict(X_df)
    from sklearn.metrics import classification_report as _cr
    print(f"  [cat] Evaluasi in-sample:")
    print(_cr(y_cat, y_pred, target_names=le.classes_, digits=3, zero_division=0))

    return cat_model, le

# MODUL 5 — TRAINING / FINE-TUNING
# ═══════════════════════════════════════════════════════════════════════════════

def train_xgboost(
    X: np.ndarray,
    y: np.ndarray,
    old_model: XGBClassifier = None,
    params: dict = None,
) -> XGBClassifier:
    """
    Training XGBoost.
    Jika old_model tersedia dan feature-compatible → warm-start dari booster lama.
    Jika tidak compatible → ambil hyperparams lama, reset booster.
    """
    p = {**XGB_PARAMS, **(params or {})}
    X_df = pd.DataFrame(X, columns=FEATURES)

    if old_model is not None:
        try:
            old_feats = old_model.get_booster().feature_names
            compatible = (old_feats is None) or (set(old_feats) == set(FEATURES))
        except Exception:
            compatible = False

        if compatible:
            booster = old_model.get_booster()
            booster.feature_names = FEATURES
            model = XGBClassifier(**p)
            model.fit(X_df, y, xgb_model=booster, verbose=False)
            print("  [train] Warm-start dari booster lama ✓")
        else:
            print("  [train] Feature space berbeda → training ulang "
                  "(hyperparams lama dipakai sebagai init).")
            try:
                for k, v in old_model.get_params().items():
                    if k in p and v is not None:
                        p[k] = v
            except Exception:
                pass
            model = XGBClassifier(**p)
            model.fit(X_df, y, verbose=False)
    else:
        print("  [train] Training dari nol ...")
        model = XGBClassifier(**p)
        model.fit(X_df, y, verbose=False)

    return model


# ═══════════════════════════════════════════════════════════════════════════════
# MODUL 6 — EVALUASI
# ═══════════════════════════════════════════════════════════════════════════════

def evaluate_model(model: XGBClassifier, X: np.ndarray, y: np.ndarray,
                   label: str = ""):
    """
    Cetak laporan evaluasi lengkap:
      - 5-fold cross-validation (ROC-AUC, Average Precision, F1)
      - Classification report
      - Confusion matrix + FPR / FNR
      - Feature importance bar chart
    """
    tag = f" [{label}]" if label else ""
    print(f"\n{SEP2}")
    print(f"  EVALUASI MODEL{tag}")
    print(SEP2)

    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    X_df = pd.DataFrame(X, columns=FEATURES)

    auc = cross_val_score(model, X_df, y, cv=cv, scoring="roc_auc",            n_jobs=-1)
    ap  = cross_val_score(model, X_df, y, cv=cv, scoring="average_precision",  n_jobs=-1)
    f1  = cross_val_score(model, X_df, y, cv=cv, scoring="f1",                 n_jobs=-1)

    print(f"  ROC-AUC        : {auc.mean():.4f} ± {auc.std():.4f}")
    print(f"  Avg Precision  : {ap.mean():.4f}  ± {ap.std():.4f}")
    print(f"  F1 Score       : {f1.mean():.4f}  ± {f1.std():.4f}")

    y_pred  = model.predict(X_df)
    print(f"\n  Classification report:")
    print(classification_report(y, y_pred,
                                target_names=["NORMAL", "ATTACK"], digits=4))

    cm = confusion_matrix(y, y_pred)
    tn, fp, fn, tp = cm.ravel()
    fpr = fp / (fp + tn) if (fp + tn) > 0 else 0
    fnr = fn / (fn + tp) if (fn + tp) > 0 else 0
    print(f"  Confusion matrix  :  TN={tn:>6,}  FP={fp:>6,}")
    print(f"                       FN={fn:>6,}  TP={tp:>6,}")
    print(f"\n  False Positive Rate: {fpr:.4f}  ← target: serendah mungkin")
    print(f"  False Negative Rate: {fnr:.4f}")

    # Feature importance
    fi = sorted(zip(FEATURES, model.feature_importances_), key=lambda x: -x[1])
    print(f"\n  Feature importance:")
    for feat, imp in fi:
        bar = "█" * int(imp * 40)
        print(f"    {feat:<16} {bar} {imp:.4f}")
    print(SEP2)


# ═══════════════════════════════════════════════════════════════════════════════
# MODUL 7 — FASE 1: DOMAIN ADAPTATION
# ═══════════════════════════════════════════════════════════════════════════════

def phase1_domain_adaptation(
    unsw_df: pd.DataFrame,
    normal_df: pd.DataFrame,
    old_model: XGBClassifier = None,
) -> tuple:
    """
    Fase 1: Gabungkan attack UNSW + normal traffic asli,
    normalisasi distribusi, SMOTE, lalu train/fine-tune XGBoost.

    Returns
    -------
    (model, scaler, X_bal, y_bal)
    """
    print(f"\n{SEP}")
    print("  FASE 1 — DOMAIN ADAPTATION")
    print(SEP)

    # Ambil HANYA attack dari UNSW (normal UNSW dibuang,
    # diganti oleh traffic aslimu yang lebih representatif)
    unsw_attack = unsw_df[unsw_df["label"] == 1].copy()
    print(f"  Attack dari UNSW  : {len(unsw_attack):,}")
    print(f"  Normal dari PCAP  : {len(normal_df):,}")

    # Gabungkan
    my_normal = normal_df[FEATURES].copy()
    my_normal["label"] = 0

    combined = pd.concat(
        [unsw_attack[FEATURES + ["label"]], my_normal],
        ignore_index=True,
    ).fillna(0)

    # Clip + normalisasi
    combined_clipped = clip_features(combined)
    scaler = QuantileTransformer(
        output_distribution="normal",
        n_quantiles=min(1000, len(combined_clipped)),
        random_state=42,
    )
    X_scaled = scaler.fit_transform(combined_clipped[FEATURES])
    y        = combined["label"].values

    print(f"  Total dataset     : {len(combined):,} "
          f"(attack={y.sum():,} | normal={(y==0).sum():,})")

    # SMOTE
    print("\n  [smote] Menyeimbangkan class ...")
    X_bal, y_bal = apply_smote(X_scaled, y)

    # Train
    print("\n  [train] Training XGBoost ...")
    model = train_xgboost(X_bal, y_bal, old_model=old_model)

    # Evaluasi
    evaluate_model(model, X_bal, y_bal, label="Fase 1")

    # Training model kategori (multiclass)
    print("\n  [cat] Training model kategori serangan ...")
    cat_model, label_encoder = train_cat_model(unsw_df, scaler)

    return model, scaler, X_bal, y_bal, cat_model, label_encoder


# ═══════════════════════════════════════════════════════════════════════════════
# MODUL 8 — FASE 2: PSEUDO LABELING LOOP
# ═══════════════════════════════════════════════════════════════════════════════

def phase2_pseudo_labeling(
    model: XGBClassifier,
    scaler: QuantileTransformer,
    unsw_df: pd.DataFrame,
    unlabeled_df: pd.DataFrame,
    cat_model: XGBClassifier = None,
    label_encoder: LabelEncoder = None,
    n_iterations: int = 3,
    confidence_threshold: float = 0.92,
    threshold_decay: float = 0.03,
    min_threshold: float = 0.75,
) -> tuple:
    """
    Fase 2: Pseudo labeling iteratif.

    Setiap iterasi:
      1. Model memberi skor confidence ke seluruh traffic asli
      2. Flow >= threshold → ambil sebagai pseudo label
      3. Gabungkan dengan anchor UNSW attack
      4. Fit scaler baru, SMOTE, retrain model
      5. Turunkan threshold sedikit untuk iterasi berikutnya

    Parameters
    ----------
    threshold_decay : float
        Seberapa besar threshold diturunkan per iterasi (default 0.03).
        Model semakin yakin seiring iterasi, jadi threshold bisa sedikit
        lebih longgar untuk memperluas coverage pseudo label.
    min_threshold : float
        Batas bawah threshold — tidak boleh di bawah nilai ini
        untuk menghindari pseudo label yang terlalu noisy.

    Returns
    -------
    (model, scaler)
    """
    print(f"\n{SEP}")
    print("  FASE 2 — PSEUDO LABELING LOOP")
    print(f"  Iterasi   : {n_iterations}")
    print(f"  Threshold : {confidence_threshold} (decay {threshold_decay}/iterasi)")
    print(SEP)

    # Anchor: attack dari UNSW (tidak berubah sepanjang iterasi)
    unsw_attack = unsw_df[unsw_df["label"] == 1][FEATURES + ["label"]].copy()
    print(f"  Anchor UNSW attack : {len(unsw_attack):,} sampel (tetap di semua iterasi)")

    current_threshold = confidence_threshold

    for iteration in range(1, n_iterations + 1):
        print(f"\n{'─'*50}")
        print(f"  Iterasi {iteration}/{n_iterations}  "
              f"| confidence threshold = {current_threshold:.2f}")
        print(f"{'─'*50}")

        # ── Step A: Prediksi confidence ke traffic asli ────────────────────
        X_unlabeled = transform_features(unlabeled_df, scaler)
        probas       = model.predict_proba(
            pd.DataFrame(X_unlabeled, columns=FEATURES)
        )
        prob_normal = probas[:, 0]
        prob_attack = probas[:, 1]

        # ── Step B: Filter berdasarkan threshold ───────────────────────────
        mask_normal = prob_normal >= current_threshold
        mask_attack = prob_attack >= current_threshold
        mask_keep   = mask_normal | mask_attack

        n_pn = mask_normal.sum()
        n_pa = mask_attack.sum()
        n_disc = (~mask_keep).sum()

        print(f"  Pseudo NORMAL  : {n_pn:,}")
        print(f"  Pseudo ATTACK  : {n_pa:,}")
        print(f"  Dibuang (ragu) : {n_disc:,} "
              f"({n_disc/len(unlabeled_df)*100:.1f}%)")

        if mask_keep.sum() == 0:
            print("  WARN: Tidak ada pseudo label yang memenuhi threshold.")
            print("  Coba turunkan --threshold atau tambah data PCAP.")
            print("  Melanjutkan dengan model dari iterasi sebelumnya ...")
            break

        # ── Step C: Bangun pseudo dataset ──────────────────────────────────
        pseudo_df          = unlabeled_df[FEATURES][mask_keep].copy()
        pseudo_df["label"] = np.where(
            prob_attack[mask_keep] >= current_threshold, 1, 0
        )

        # ── Step D: Gabungkan anchor + pseudo ──────────────────────────────
        combined = pd.concat(
            [unsw_attack, pseudo_df],
            ignore_index=True,
        ).fillna(0)

        y_combined = combined["label"].values
        n_atk_combined = (y_combined == 1).sum()
        n_nrm_combined = (y_combined == 0).sum()
        print(f"\n  Dataset iterasi ini : {len(combined):,} "
              f"(attack={n_atk_combined:,} | normal={n_nrm_combined:,})")

        # ── Step E: Fit scaler baru pada combined ──────────────────────────
        # Penting: scaler harus di-fit ulang tiap iterasi karena
        # distribusi combined berubah seiring pseudo label bertambah
        combined_clipped = clip_features(combined)
        scaler_new = QuantileTransformer(
            output_distribution="normal",
            n_quantiles=min(1000, len(combined_clipped)),
            random_state=42,
        )
        X_combined = scaler_new.fit_transform(combined_clipped[FEATURES])

        # ── Step F: SMOTE + retrain ────────────────────────────────────────
        print("  [smote] Menyeimbangkan class ...")
        X_bal, y_bal = apply_smote(X_combined, y_combined)

        print("  [train] Retrain XGBoost ...")
        model_new = train_xgboost(X_bal, y_bal)   # tidak warm-start antar iterasi
                                                    # agar model bisa "lupa" bias lama

        # ── Step G: Evaluasi singkat ───────────────────────────────────────
        X_df = pd.DataFrame(X_bal, columns=FEATURES)
        y_pred  = model_new.predict(X_df)
        y_proba = model_new.predict_proba(X_df)[:, 1]
        cm  = confusion_matrix(y_bal, y_pred)
        tn, fp, fn, tp = cm.ravel()
        fpr = fp / (fp + tn) if (fp + tn) > 0 else 0
        print(f"  In-sample FPR  : {fpr:.4f}")
        print(f"  In-sample ROC  : {roc_auc_score(y_bal, y_proba):.4f}")

        # ── Step H: Update untuk iterasi berikutnya ────────────────────────
        model  = model_new
        scaler = scaler_new

        current_threshold = max(
            min_threshold,
            current_threshold - threshold_decay,
        )
        print(f"  Threshold iterasi berikutnya: {current_threshold:.2f}")

    # Evaluasi akhir setelah semua iterasi
    print(f"\n{SEP}")
    print("  EVALUASI AKHIR SETELAH PSEUDO LABELING")
    X_final, y_final = apply_smote(
        transform_features(
            pd.concat([unsw_attack, unlabeled_df[FEATURES].assign(label=0)],
                      ignore_index=True).fillna(0),
            scaler
        ),
        np.concatenate([
            unsw_attack["label"].values,
            np.zeros(len(unlabeled_df), dtype=int),
        ]),
    )
    evaluate_model(model, X_final, y_final, label="Fase 2 Final")

    # Retrain cat_model pakai scaler final
    if cat_model is not None and label_encoder is not None:
        print("\n  [cat] Update model kategori dengan scaler final ...")
        cat_model, label_encoder = train_cat_model(unsw_df, scaler)

    return model, scaler, cat_model, label_encoder


# ═══════════════════════════════════════════════════════════════════════════════
# MODUL 9 — SIMPAN & LOAD BUNDLE
# ═══════════════════════════════════════════════════════════════════════════════

def save_bundle(model: XGBClassifier, scaler: QuantileTransformer,
                output_path: str, metadata: dict = None,
                cat_model: XGBClassifier = None,
                label_encoder: LabelEncoder = None):
    """
    Simpan bundle dalam format dict:
      {
        'model'         : XGBClassifier (binary: NORMAL/ATTACK),
        'cat_model'     : XGBClassifier (multiclass: jenis attack) | None,
        'label_encoder' : LabelEncoder untuk cat_model | None,
        'scaler'        : QuantileTransformer,
        'features'      : list[str],
        'metadata'      : dict (opsional)
      }
    """
    bundle = {
        "model":         model,
        "cat_model":     cat_model,
        "label_encoder": label_encoder,
        "scaler":        scaler,
        "features":      FEATURES,
        "metadata":      metadata or {},
    }
    with open(output_path, "wb") as f:
        pickle.dump(bundle, f)
    size_mb = Path(output_path).stat().st_size / 1e6
    has_cat = cat_model is not None
    print(f"\n  [save] Bundle disimpan → {output_path}  ({size_mb:.1f} MB)")
    print(f"  [save] Binary model   : OK")
    print(f"  [save] Kategori model : {'OK — ' + str(len(label_encoder.classes_)) + ' kelas' if has_cat else 'tidak tersedia (attack_cat tidak ada di dataset)'}")


def load_bundle(bundle_path: str) -> dict:
    """Load bundle dari file .pkl."""
    with open(bundle_path, "rb") as f:
        bundle = pickle.load(f)
    # Backward compat: jika bundle adalah XGBClassifier langsung
    if isinstance(bundle, XGBClassifier):
        print("  [load] WARN: Format lama (XGBClassifier langsung) — "
              "gunakan --model untuk warm-start.")
        return None
    return bundle


# ═══════════════════════════════════════════════════════════════════════════════
# MODUL 10 — PREDIKSI
# ═══════════════════════════════════════════════════════════════════════════════

def predict_pcap(bundle_path: str, pcap_path: str, threshold: float = 0.5,
                 output_csv: str = None) -> pd.DataFrame:
    """
    End-to-end: PCAP → fitur → prediksi menggunakan bundle yang sudah ada.

    Parameters
    ----------
    threshold : float
        Probabilitas minimum untuk diklasifikasikan sebagai ATTACK.
        Default 0.5. Naikkan (mis. 0.7) untuk mengurangi false positive.

    Returns
    -------
    pd.DataFrame dengan kolom tambahan: prediction, attack_probability
    """
    print(f"\n{SEP}")
    print("  MODE PREDIKSI")
    print(SEP)

    bundle = load_bundle(bundle_path)
    if bundle is None:
        print("[ERROR] Bundle tidak valid.")
        sys.exit(1)

    model         = bundle["model"]
    scaler        = bundle["scaler"]
    cat_model     = bundle.get("cat_model")
    label_encoder = bundle.get("label_encoder")

    has_cat = cat_model is not None and label_encoder is not None
    if has_cat:
        print(f"  [cat] Model kategori tersedia: {list(label_encoder.classes_)}")
    else:
        print("  [cat] Model kategori tidak tersedia dalam bundle.")

    # Ekstrak fitur
    df = pcap_to_features(pcap_path)
    if df.empty:
        print("[ERROR] Tidak ada flow dari PCAP.")
        sys.exit(1)

    # Transform
    X_scaled = transform_features(df, scaler)
    X_df     = pd.DataFrame(X_scaled, columns=FEATURES)

    # Prediksi
    proba = model.predict_proba(X_df)[:, 1]
    preds = (proba >= threshold).astype(int)

    result = df.copy()
    result["prediction"]         = np.where(preds == 1, "ATTACK", "NORMAL")
    result["attack_probability"] = np.round(proba, 4)

    # Prediksi kategori hanya untuk flow yang terdeteksi ATTACK
    result["attack_cat"] = "-"
    if has_cat:
        attack_mask = preds == 1
        if attack_mask.sum() > 0:
            X_attack     = X_df[attack_mask]
            cat_preds    = cat_model.predict(X_attack)
            cat_probas   = cat_model.predict_proba(X_attack)
            cat_labels   = label_encoder.inverse_transform(cat_preds)
            cat_conf     = np.round(cat_probas.max(axis=1), 4)
            result.loc[attack_mask, "attack_cat"]      = cat_labels
            result.loc[attack_mask, "cat_confidence"]  = cat_conf
        else:
            result["cat_confidence"] = np.nan
    else:
        result["cat_confidence"] = np.nan

    n_attack = (result["prediction"] == "ATTACK").sum()
    n_total  = len(result)
    print(f"\n  Threshold yang dipakai : {threshold}")
    print(f"  Total flow             : {n_total}")
    print(f"  Prediksi ATTACK        : {n_attack} ({n_attack/n_total*100:.1f}%)")
    print(f"  Prediksi NORMAL        : {n_total - n_attack}")

    if n_attack > 0:
        print(f"\n  Top 5 flow mencurigakan:")
        display_cols = ["_dst_ip", "_dst_port", "_proto",
                        "attack_probability", "prediction", "attack_cat"]
        if has_cat:
            display_cols.append("cat_confidence")
        display_cols = [c for c in display_cols if c in result.columns]
        top5 = result.nlargest(5, "attack_probability")[display_cols]
        print(top5.to_string(index=False))

        if has_cat:
            print(f"\n  Distribusi kategori serangan:")
            cat_counts = result[result["prediction"] == "ATTACK"]["attack_cat"].value_counts()
            for cat, cnt in cat_counts.items():
                bar = "█" * min(cnt, 30)
                print(f"    {cat:<22} {bar} {cnt}")

    if output_csv:
        result.to_csv(output_csv, index=False)
        print(f"\n  [save] Hasil prediksi → {output_csv}")

    return result


# ═══════════════════════════════════════════════════════════════════════════════
# MAIN — COMMAND LINE INTERFACE
# ═══════════════════════════════════════════════════════════════════════════════

def cmd_train(args):
    """Handler untuk subcommand `train`."""
    print(f"\n{SEP}")
    print("  NIDS SEMI-SUPERVISED PIPELINE — MODE TRAINING")
    print(SEP)

    # ── Step 1: Ekstrak fitur dari PCAP ────────────────────────────────────
    print("\n[Step 1] Ekstrak fitur dari PCAP ...")
    normal_df = pcap_to_features(args.pcap)
    if normal_df.empty:
        print("[ERROR] Tidak ada flow dari PCAP.")
        sys.exit(1)

    # ── Step 2: Load UNSW-NB15 ─────────────────────────────────────────────
    print("\n[Step 2] Load UNSW-NB15 ...")
    unsw_df = load_unsw(args.unsw)

    # ── Step 3: Load model lama (opsional) ─────────────────────────────────
    old_model = None
    if args.model:
        print("\n[Step 3] Load model lama ...")
        try:
            old_model = load_old_model(args.model)
        except Exception as e:
            print(f"  WARN: Gagal load model lama ({e}) → training dari nol.")

    # ── Step 4: Fase 1 — Domain Adaptation ────────────────────────────────
    model, scaler, X_bal, y_bal, cat_model, label_encoder = phase1_domain_adaptation(
        unsw_df, normal_df, old_model=old_model
    )

    # ── Step 5: Fase 2 — Pseudo Labeling (opsional) ────────────────────────
    if args.pseudo:
        model, scaler, cat_model, label_encoder = phase2_pseudo_labeling(
            model          = model,
            scaler         = scaler,
            unsw_df        = unsw_df,
            unlabeled_df   = normal_df,
            cat_model      = cat_model,
            label_encoder  = label_encoder,
            n_iterations   = args.iterations,
            confidence_threshold = args.threshold,
        )

    # ── Step 6: Simpan ─────────────────────────────────────────────────────
    meta = {
        "pcap_path":    args.pcap,
        "unsw_path":    args.unsw,
        "pseudo":       args.pseudo,
        "n_iterations": args.iterations if args.pseudo else 0,
        "threshold":    args.threshold if args.pseudo else None,
    }
    save_bundle(model, scaler, args.output, metadata=meta,
                cat_model=cat_model, label_encoder=label_encoder)

    print(f"\n{SEP}")
    print("  SELESAI!")
    print(f"  Model bundle : {args.output}")
    print(f"\n  Untuk prediksi jalankan:")
    print(f"    python nids_full.py predict \\")
    print(f"        --bundle {args.output} \\")
    print(f"        --pcap   traffic_baru.pcap \\")
    print(f"        --output hasil.csv")
    print(SEP)


def cmd_predict(args):
    """Handler untuk subcommand `predict`."""
    predict_pcap(
        bundle_path = args.bundle,
        pcap_path   = args.pcap,
        threshold   = args.threshold,
        output_csv  = args.output,
    )
    print(f"\n{SEP}")
    print("  SELESAI!")
    print(SEP)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog        = "nids_full.py",
        description = "NIDS Semi-supervised Pipeline (Domain Adaptation + Pseudo Labeling)",
        formatter_class = argparse.RawDescriptionHelpFormatter,
        epilog = """
Contoh penggunaan:
─────────────────────────────────────────────────────
  # Training Fase 1 saja (domain adaptation)
  python nids_full.py train \\
      --unsw   UNSW_NB15_training-set.csv \\
      --pcap   traffic_normal.pcap \\
      --model  model_lama.pkl \\
      --output model_v2.pkl

  # Training Fase 1 + Fase 2 (+ pseudo labeling 3 iterasi)
  python nids_full.py train \\
      --unsw       UNSW_NB15_training-set.csv \\
      --pcap       traffic_normal.pcap \\
      --model      model_lama.pkl \\
      --pseudo \\
      --iterations 3 \\
      --threshold  0.92 \\
      --output     model_v2_pseudo.pkl

  # Prediksi PCAP baru
  python nids_full.py predict \\
      --bundle model_v2_pseudo.pkl \\
      --pcap   traffic_baru.pcap \\
      --output hasil_prediksi.csv

  # Prediksi dengan threshold lebih ketat (kurangi false positive)
  python nids_full.py predict \\
      --bundle    model_v2_pseudo.pkl \\
      --pcap      traffic_baru.pcap \\
      --threshold 0.75 \\
      --output    hasil.csv
─────────────────────────────────────────────────────
        """
    )

    subparsers = parser.add_subparsers(dest="command", required=True)

    # ── Subcommand: train ──────────────────────────────────────────────────
    train_p = subparsers.add_parser("train", help="Training / retrain model")
    train_p.add_argument("--unsw",   required=True,
                         help="Path CSV UNSW-NB15 (training set)")
    train_p.add_argument("--pcap",   required=True,
                         help="Path PCAP traffic normal dari jaringanmu")
    train_p.add_argument("--model",  default=None,
                         help="(Opsional) Path model lama .pkl untuk warm-start")
    train_p.add_argument("--output", default="model_nids_v2.pkl",
                         help="Path output model bundle (default: model_nids_v2.pkl)")
    train_p.add_argument("--pseudo", action="store_true",
                         help="Aktifkan pseudo labeling (Fase 2) setelah domain adaptation")
    train_p.add_argument("--iterations", type=int, default=3,
                         help="Jumlah iterasi pseudo labeling (default: 3)")
    train_p.add_argument("--threshold", type=float, default=0.92,
                         help="Confidence threshold pseudo labeling (default: 0.92)")

    # ── Subcommand: predict ────────────────────────────────────────────────
    pred_p = subparsers.add_parser("predict", help="Prediksi PCAP dengan model yang sudah ada")
    pred_p.add_argument("--bundle",    required=True,
                        help="Path model bundle .pkl (output dari train)")
    pred_p.add_argument("--pcap",      required=True,
                        help="Path PCAP yang ingin diprediksi")
    pred_p.add_argument("--output",    default="hasil_prediksi.csv",
                        help="Path output CSV hasil prediksi (default: hasil_prediksi.csv)")
    pred_p.add_argument("--threshold", type=float, default=0.5,
                        help="Threshold probabilitas untuk ATTACK (default: 0.5, "
                             "naikkan untuk kurangi false positive)")

    return parser


def main():
    parser = build_parser()
    args   = parser.parse_args()

    if args.command == "train":
        cmd_train(args)
    elif args.command == "predict":
        cmd_predict(args)


if __name__ == "__main__":
    main()