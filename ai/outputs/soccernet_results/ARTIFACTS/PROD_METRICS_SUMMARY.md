# Production Metrics Summary

Generated: 2026-03-03T11:40:19

## HSV Baseline (Full)
- Tracker: `hsv_baseline_full`
- HOTA: 21.242
- IDF1: 22.118
- MOTA: 0.13356
- IDSW: 52701.0

## HSV Baseline Postprocessed (Full)
- Tracker: `hsv_baseline_full_post`
- HOTA: 20.786
- IDF1: 21.787
- MOTA: -4.5615
- IDSW: 50400.0

## DeepReID Raw Sweep (Pretrained)
| tracker | w_iou | w_app | HOTA | IDF1 | MOTA | IDSW |
|---|---:|---:|---:|---:|---:|---:|
| deepreid_w60_40 | 0.6 | 0.4 | 73.99 | 81.132 | 95.408 | 1840.0 |
| deepreid_w65_35 | 0.65 | 0.35 | 73.877 | 81.013 | 95.426 | 1821.0 |
| deepreid_w70_30 | 0.7 | 0.3 | 73.793 | 80.94 | 95.402 | 1861.0 |
| deepreid_w80_20 | 0.8 | 0.2 | 73.703 | 80.852 | 95.375 | 1894.0 |
| deepreid_w75_25 | 0.75 | 0.25 | 73.671 | 80.769 | 95.385 | 1897.0 |

## DeepReID Postprocessed Sweep (Pretrained)
| tracker | w_iou | w_app | HOTA | IDF1 | MOTA | IDSW |
|---|---:|---:|---:|---:|---:|---:|
| deepreid_w60_40_post | 0.6 | 0.4 | 73.953 | 81.106 | 95.325 | 1815.0 |
| deepreid_w65_35_post | 0.65 | 0.35 | 73.841 | 80.987 | 95.344 | 1796.0 |
| deepreid_w70_30_post | 0.7 | 0.3 | 73.756 | 80.913 | 95.318 | 1835.0 |
| deepreid_w80_20_post | 0.8 | 0.2 | 73.666 | 80.826 | 95.29 | 1866.0 |
| deepreid_w75_25_post | 0.75 | 0.25 | 73.633 | 80.742 | 95.3 | 1871.0 |

## DeepReID Fine-Tuned Sweep
| tracker | w_iou | w_app | HOTA | IDF1 | MOTA | IDSW |
|---|---:|---:|---:|---:|---:|---:|
| deepreid_w50_50_ft | 0.5 | 0.5 | 76.382 | 84.133 | 95.498 | 1555.0 |
| deepreid_w55_45_ft | 0.55 | 0.45 | 76.147 | 83.846 | 95.483 | 1593.0 |
| deepreid_w60_40_ft | 0.6 | 0.4 | 75.989 | 83.649 | 95.492 | 1627.0 |
| deepreid_w70_30_ft | 0.7 | 0.3 | 75.972 | 83.627 | 95.505 | 1608.0 |
| deepreid_w75_25_ft | 0.75 | 0.25 | 75.893 | 83.48 | 95.505 | 1628.0 |
| deepreid_w65_35_ft | 0.65 | 0.35 | 75.884 | 83.446 | 95.506 | 1662.0 |
| deepreid_w80_20_ft | 0.8 | 0.2 | 75.815 | 83.407 | 95.506 | 1652.0 |

## DeepReID Fine-Tuned Postprocessed Sweep
| tracker | w_iou | w_app | HOTA | IDF1 | MOTA | IDSW |
|---|---:|---:|---:|---:|---:|---:|
| deepreid_w50_50_ft_post | 0.5 | 0.5 | 76.352 | 84.112 | 95.43 | 1526.0 |
| deepreid_w55_45_ft_post | 0.55 | 0.45 | 76.117 | 83.824 | 95.415 | 1564.0 |
| deepreid_w60_40_ft_post | 0.6 | 0.4 | 75.964 | 83.631 | 95.432 | 1597.0 |
| deepreid_w70_30_ft_post | 0.7 | 0.3 | 75.945 | 83.609 | 95.441 | 1578.0 |
| deepreid_w75_25_ft_post | 0.75 | 0.25 | 75.865 | 83.46 | 95.439 | 1598.0 |
| deepreid_w65_35_ft_post | 0.65 | 0.35 | 75.858 | 83.428 | 95.444 | 1634.0 |
| deepreid_w80_20_ft_post | 0.8 | 0.2 | 75.789 | 83.389 | 95.443 | 1617.0 |

## DeepReID Post - Raw Delta
| tracker | dHOTA | dIDF1 | dMOTA | dIDSW |
|---|---:|---:|---:|---:|
| deepreid_w80_20 | -0.037 | -0.026 | -0.085 | -28.0 |
| deepreid_w75_25 | -0.038 | -0.027 | -0.085 | -26.0 |
| deepreid_w70_30 | -0.037 | -0.027 | -0.084 | -26.0 |
| deepreid_w65_35 | -0.036 | -0.026 | -0.082 | -25.0 |
| deepreid_w60_40 | -0.037 | -0.026 | -0.083 | -25.0 |

## DeepReID Fine-Tuned - Raw Delta
| tracker | dHOTA | dIDF1 | dMOTA | dIDSW |
|---|---:|---:|---:|---:|
| deepreid_w80_20_ft | 2.112 | 2.555 | 0.131 | -242.0 |
| deepreid_w75_25_ft | 2.222 | 2.711 | 0.12 | -269.0 |
| deepreid_w70_30_ft | 2.179 | 2.687 | 0.103 | -253.0 |
| deepreid_w65_35_ft | 2.007 | 2.433 | 0.08 | -159.0 |
| deepreid_w60_40_ft | 1.999 | 2.517 | 0.084 | -213.0 |

## DeepReID FT Post - FT Delta
| tracker | dHOTA | dIDF1 | dMOTA | dIDSW |
|---|---:|---:|---:|---:|
| deepreid_w80_20_ft | -0.026 | -0.018 | -0.063 | -35.0 |
| deepreid_w75_25_ft | -0.028 | -0.02 | -0.066 | -30.0 |
| deepreid_w70_30_ft | -0.027 | -0.018 | -0.064 | -30.0 |
| deepreid_w65_35_ft | -0.026 | -0.018 | -0.062 | -28.0 |
| deepreid_w60_40_ft | -0.025 | -0.018 | -0.06 | -30.0 |
| deepreid_w55_45_ft | -0.03 | -0.022 | -0.068 | -29.0 |
| deepreid_w50_50_ft | -0.03 | -0.021 | -0.068 | -29.0 |

- Raw best HOTA: `deepreid_w60_40` (73.99)
- Raw best IDSW: `deepreid_w65_35` (1821.0)
- Post best HOTA: `deepreid_w60_40_post` (73.953)
- Post best IDSW: `deepreid_w65_35_post` (1796.0)
- FT best HOTA: `deepreid_w50_50_ft` (76.382)
- FT best IDSW: `deepreid_w50_50_ft` (1555.0)
- FT Post best HOTA: `deepreid_w50_50_ft_post` (76.352)
- FT Post best IDSW: `deepreid_w50_50_ft_post` (1526.0)
