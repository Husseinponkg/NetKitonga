from typing import Optional, List
import asyncio
import secrets
import base64
from decimal import Decimal
from fastapi import APIRouter, Query, Depends, HTTPException, status, Security, Request
from fastapi.security import APIKeyHeader, OAuth2PasswordBearer
from pydantic import BaseModel, Field, EmailStr
from controllers.admin import AdminController
from services.disbursements import DisbursementService
from utils.security import check_rate_limit, tenant_auth_limiter

router = APIRouter()
admin_controller = AdminController()

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/admin/login", scopes={"admin": "Full access"})
api_key_header = APIKeyHeader(name="X-API-Key", auto_error=False)

# In-memory admin token store: token -> admin_id
_admin_tokens: dict[str, int] = {}


def _make_admin_token(admin_id: int) -> str:
    raw = f"nk_admin:{admin_id}:{secrets.token_urlsafe(16)}"
    return base64.urlsafe_b64encode(raw.encode()).decode()


def _verify_admin_token(token: str) -> int | None:
    try:
        raw = base64.urlsafe_b64decode(token.encode()).decode()
        if not raw.startswith("nk_admin:"):
            return None
        parts = raw.split(":")
        if len(parts) < 2:
            return None
        return int(parts[1])
    except Exception:
        return None


async def verify_admin(
    oauth_token: str = Security(oauth2_scheme),
    api_key: str = Security(api_key_header),
) -> int:
    token = oauth_token or api_key
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing authentication. Provide Authorization: Bearer <token> or X-API-Key header.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    admin_id = _verify_admin_token(token)
    if admin_id is None:
        admin_id = _admin_tokens.get(token)
    if admin_id is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired admin token.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return admin_id


def _client_key(request: Request) -> str:
    client = request.client
    return client.host if client else "unknown"


class AdminLoginRequest(BaseModel):
    email: str
    password: str


class AdminCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)
    phone_number: str = Field(default="", max_length=30)


class AdminUpdateRequest(BaseModel):
    admin_id: int
    name: Optional[str] = None
    email: Optional[EmailStr] = None
    password: Optional[str] = None
    phone_number: Optional[str] = None


class LogCreateRequest(BaseModel):
    tenant_id: Optional[int] = None
    action: str
    entity_type: str
    entity_id: Optional[int] = None
    metadata: Optional[dict] = None


class AdminSendSMSRequest(BaseModel):
    phone_numbers: List[str]
    text: str

class TenantUpdateRequest(BaseModel):
    tenant_id: int
    status: str
    tenant_id: int
    status: str


class RouterUpdateRequest(BaseModel):
    router_id: int
    status: str


class PackageUpdateRequest(BaseModel):
    package_id: int
    status: str


class VoucherUpdateRequest(BaseModel):
    voucher_id: int
    status: str


class PaymentUpdateRequest(BaseModel):
    payment_id: int
    status: str


class SessionTerminateRequest(BaseModel):
    session_id: str


class SystemCashoutRequest(BaseModel):
    admin_id: int
    password: str
    gross_amount: Decimal = Field(..., gt=0, decimal_places=2)
    recipient_number: str = Field(..., min_length=9, max_length=30)
    payout_provider: str = Field(..., pattern="^(Mpesa|Tigo|Airtel|Halopesa|Azampesa)$")


@router.post("/login")
async def login_admin(request: Request, payload: AdminLoginRequest):
    check_rate_limit(f"admin_login:{_client_key(request)}")
    result = await admin_controller.login(payload.email, payload.password)
    admin = result.get("admin", {})
    admin_id = admin.get("id")
    token = _make_admin_token(admin_id) if admin_id else None
    if token:
        _admin_tokens[token] = admin_id
    result["token"] = token
    result["token_type"] = "Bearer"
    return result


@router.get("/admins", dependencies=[Depends(verify_admin)])
async def list_admins():
    return await admin_controller.list_admins()


@router.post("/admins", dependencies=[Depends(verify_admin)])
async def create_admin(request: Request, payload: AdminCreateRequest):
    check_rate_limit(f"admin_create:{_client_key(request)}")
    return await admin_controller.create_admin(
        payload.name, payload.email, payload.password, payload.phone_number
    )


@router.put("/admins", dependencies=[Depends(verify_admin)])
async def update_admin(payload: AdminUpdateRequest):
    return await admin_controller.update_admin(
        payload.admin_id, payload.name, payload.email, payload.password, payload.phone_number
    )


@router.delete("/admins/{admin_id}", dependencies=[Depends(verify_admin)])
async def delete_admin(admin_id: int):
    return await admin_controller.delete_admin(admin_id)


@router.get("/stats", dependencies=[Depends(verify_admin)])
async def get_admin_stats():
    return await admin_controller.get_stats()

@router.get("/revenue", dependencies=[Depends(verify_admin)])
async def get_system_revenue():
    return await admin_controller.get_system_revenue()


@router.post("/revenue/cashout", dependencies=[Depends(verify_admin)])
async def create_system_cashout(payload: SystemCashoutRequest):
    return await admin_controller.create_system_cashout(
        payload.admin_id,
        payload.password,
        payload.gross_amount,
        payload.recipient_number,
        payload.payout_provider,
    )


@router.get("/disbursement/balance", dependencies=[Depends(verify_admin)])
async def get_disbursement_balance():
    return await asyncio.to_thread(DisbursementService().check_balance)


@router.get("/logs", dependencies=[Depends(verify_admin)])
async def list_logs(tenant_id: Optional[int] = Query(None), limit: int = Query(100, le=500)):
    return await admin_controller.list_logs(tenant_id, limit)


@router.post("/logs", dependencies=[Depends(verify_admin)])
async def create_log(payload: LogCreateRequest):
    return await admin_controller.create_log(payload.tenant_id, payload.action, payload.entity_type, payload.entity_id, payload.metadata)


@router.delete("/logs/{log_id}", dependencies=[Depends(verify_admin)])
async def delete_log(log_id: int):
    return await admin_controller.delete_log(log_id)


@router.get("/tenants", dependencies=[Depends(verify_admin)])
async def list_tenants():
    return await admin_controller.list_tenants()


@router.post("/sms/send", dependencies=[Depends(verify_admin)])
async def admin_send_sms(payload: AdminSendSMSRequest):
    return await admin_controller.admin_send_sms(payload.phone_numbers, payload.text)
async def update_tenant_status(payload: TenantUpdateRequest):
    return await admin_controller.update_tenant_status(payload.tenant_id, payload.status)


@router.delete("/tenants/{tenant_id}", dependencies=[Depends(verify_admin)])
async def delete_tenant(tenant_id: int):
    return await admin_controller.delete_tenant(tenant_id)


@router.get("/routers", dependencies=[Depends(verify_admin)])
async def list_routers():
    return await admin_controller.list_routers()


@router.put("/routers/status", dependencies=[Depends(verify_admin)])
async def update_router_status(payload: RouterUpdateRequest):
    return await admin_controller.update_router_status(payload.router_id, payload.status)


@router.delete("/routers/{router_id}", dependencies=[Depends(verify_admin)])
async def delete_router(router_id: int):
    return await admin_controller.delete_router(router_id)


@router.get("/packages", dependencies=[Depends(verify_admin)])
async def list_packages():
    return await admin_controller.list_packages()


@router.put("/packages/status", dependencies=[Depends(verify_admin)])
async def update_package_status(payload: PackageUpdateRequest):
    return await admin_controller.update_package_status(payload.package_id, payload.status)


@router.delete("/packages/{package_id}", dependencies=[Depends(verify_admin)])
async def delete_package(package_id: int):
    return await admin_controller.delete_package(package_id)


@router.get("/vouchers", dependencies=[Depends(verify_admin)])
async def list_vouchers():
    return await admin_controller.list_vouchers()


@router.put("/vouchers/status", dependencies=[Depends(verify_admin)])
async def update_voucher_status(payload: VoucherUpdateRequest):
    return await admin_controller.update_voucher_status(payload.voucher_id, payload.status)


@router.delete("/vouchers/{voucher_id}", dependencies=[Depends(verify_admin)])
async def delete_voucher(voucher_id: int):
    return await admin_controller.delete_voucher(voucher_id)


@router.get("/payments", dependencies=[Depends(verify_admin)])
async def list_payments():
    return await admin_controller.list_payments()


@router.put("/payments/status", dependencies=[Depends(verify_admin)])
async def update_payment_status(payload: PaymentUpdateRequest):
    return await admin_controller.update_payment_status(payload.payment_id, payload.status)


@router.get("/sessions", dependencies=[Depends(verify_admin)])
async def list_sessions():
    return await admin_controller.list_sessions()


@router.post("/sessions/terminate", dependencies=[Depends(verify_admin)])
async def terminate_session(payload: SessionTerminateRequest):
    return await admin_controller.terminate_session(payload.session_id)


@router.delete("/sessions/history", dependencies=[Depends(verify_admin)])
async def delete_all_sessions():
    return await admin_controller.delete_all_sessions()


@router.delete("/sessions/{session_id}", dependencies=[Depends(verify_admin)])
async def delete_session(session_id: str):
    return await admin_controller.delete_session(session_id)

@router.post("/tenants/status", dependencies=[Depends(verify_admin)])
async def update_tenant_status_post(payload: TenantUpdateRequest):
    return await admin_controller.update_tenant_status(payload.tenant_id, payload.status)

@router.put("/tenants/status", dependencies=[Depends(verify_admin)])
async def update_tenant_status_put(payload: TenantUpdateRequest):
    return await admin_controller.update_tenant_status(payload.tenant_id, payload.status)

@router.post("/routers/status", dependencies=[Depends(verify_admin)])
async def update_router_status_post(payload: RouterUpdateRequest):
    return await admin_controller.update_router_status(payload.router_id, payload.status)

@router.put("/routers/status", dependencies=[Depends(verify_admin)])
async def update_router_status_put(payload: RouterUpdateRequest):
    return await admin_controller.update_router_status(payload.router_id, payload.status)

@router.post("/packages/status", dependencies=[Depends(verify_admin)])
async def update_package_status_post(payload: PackageUpdateRequest):
    return await admin_controller.update_package_status(payload.package_id, payload.status)

@router.put("/packages/status", dependencies=[Depends(verify_admin)])
async def update_package_status_put(payload: PackageUpdateRequest):
    return await admin_controller.update_package_status(payload.package_id, payload.status)

@router.post("/vouchers/status", dependencies=[Depends(verify_admin)])
async def update_voucher_status_post(payload: VoucherUpdateRequest):
    return await admin_controller.update_voucher_status(payload.voucher_id, payload.status)

@router.put("/vouchers/status", dependencies=[Depends(verify_admin)])
async def update_voucher_status_put(payload: VoucherUpdateRequest):
    return await admin_controller.update_voucher_status(payload.voucher_id, payload.status)

@router.post("/payments/status", dependencies=[Depends(verify_admin)])
async def update_payment_status_post(payload: PaymentUpdateRequest):
    return await admin_controller.update_payment_status(payload.payment_id, payload.status)

@router.put("/payments/status", dependencies=[Depends(verify_admin)])
async def update_payment_status_put(payload: PaymentUpdateRequest):
    return await admin_controller.update_payment_status(payload.payment_id, payload.status)
