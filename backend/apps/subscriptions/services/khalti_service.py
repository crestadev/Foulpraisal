"""
Khalti ePayment service — handles initiate and lookup API calls.

Uses the official Khalti web checkout flow:
  1. POST /epayment/initiate/  → returns pidx + payment_url
  2. POST /epayment/lookup/    → verifies payment status by pidx
"""
import logging
import requests
from django.conf import settings

logger = logging.getLogger(__name__)

INITIATE_PATH = "/epayment/initiate/"
LOOKUP_PATH = "/epayment/lookup/"


def _headers():
    return {
        "Authorization": f"key {settings.KHALTI_SECRET_KEY}",
        "Content-Type": "application/json",
    }


def initiate_payment(*, amount_paisa, purchase_order_id, purchase_order_name,
                     return_url=None, website_url=None, customer_info=None):
    """
    Call Khalti's initiate endpoint.

    Args:
        amount_paisa: int, amount in paisa (NPR * 100)
        purchase_order_id: str, unique order identifier
        purchase_order_name: str, human-readable order name
        return_url: str, URL Khalti redirects to after payment
        website_url: str, merchant website URL
        customer_info: dict with optional name, email, phone

    Returns:
        dict with keys: success, pidx, payment_url, raw_response
    """
    url = f"{settings.KHALTI_BASE_URL}{INITIATE_PATH}"
    payload = {
        "return_url": return_url or settings.KHALTI_RETURN_URL,
        "website_url": website_url or settings.FRONTEND_URL,
        "amount": amount_paisa,
        "purchase_order_id": purchase_order_id,
        "purchase_order_name": purchase_order_name,
    }

    if customer_info:
        payload["customer_info"] = customer_info

    try:
        resp = requests.post(url, json=payload, headers=_headers(), timeout=30)
        data = resp.json()

        if resp.status_code == 200 and data.get("pidx"):
            logger.info("Khalti initiate success: pidx=%s", data["pidx"])
            return {
                "success": True,
                "pidx": data["pidx"],
                "payment_url": data.get("payment_url", ""),
                "raw_response": data,
            }

        logger.warning("Khalti initiate failed: %s %s", resp.status_code, data)
        return {
            "success": False,
            "pidx": "",
            "payment_url": "",
            "raw_response": data,
            "error": data.get("detail", str(data)),
        }

    except requests.RequestException as exc:
        logger.error("Khalti initiate request error: %s", exc)
        return {
            "success": False,
            "pidx": "",
            "payment_url": "",
            "raw_response": None,
            "error": str(exc),
        }


def lookup_payment(pidx):
    """
    Verify a payment by calling Khalti's lookup endpoint.

    Args:
        pidx: str, the payment index received from initiate

    Returns:
        dict with keys: success, status, transaction_id, raw_response
        status is one of: Completed, Pending, Initiated, Refunded, Expired, User canceled
    """
    url = f"{settings.KHALTI_BASE_URL}{LOOKUP_PATH}"
    payload = {"pidx": pidx}

    try:
        resp = requests.post(url, json=payload, headers=_headers(), timeout=30)
        data = resp.json()

        if resp.status_code == 200:
            khalti_status = data.get("status", "")
            logger.info("Khalti lookup: pidx=%s status=%s", pidx, khalti_status)
            return {
                "success": True,
                "status": khalti_status,
                "transaction_id": data.get("transaction_id", ""),
                "total_amount": data.get("total_amount", 0),
                "raw_response": data,
            }

        logger.warning("Khalti lookup failed: %s %s", resp.status_code, data)
        return {
            "success": False,
            "status": "",
            "transaction_id": "",
            "raw_response": data,
            "error": data.get("detail", str(data)),
        }

    except requests.RequestException as exc:
        logger.error("Khalti lookup request error: %s", exc)
        return {
            "success": False,
            "status": "",
            "transaction_id": "",
            "raw_response": None,
            "error": str(exc),
        }
