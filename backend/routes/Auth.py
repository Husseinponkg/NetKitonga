from fastapi import APIRouter, HTTPException, Request
from fastapi import Depends

from backend.controllers.auth import AuthController
from backend.models.tenants import TenantRegister, TenantLogin, TenantUpdate, TenantDelete
from backend.utils.security import check_rate_limit, tenant_auth_limiter

router = APIRouter()

def _client_key(request: Request) -> str:
    client = request.client
    return client.host if client else "unknown"


@router.post("/register")
async def register(request: Request, tenant: TenantRegister) -> dict:
    check_rate_limit(f"register:{_client_key(request)}")
    auth_controller = AuthController()
    result = await auth_controller.register(
        tenant.business_name,
        tenant.system_name,
        tenant.email,
        tenant.password,
        tenant.phone_number,
    )
    message = result.get("message", "")
    if "already exists" in message:
        raise HTTPException(status_code=400, detail=message)
    if message != "User registered successfully":
        raise HTTPException(status_code=400, detail=message)
    return result


@router.post("/login")
async def login(request: Request, user: TenantLogin) -> dict:
    check_rate_limit(f"login:{_client_key(request)}")
    auth_controller = AuthController()
    result = await auth_controller.login(user.email, user.password)
    if "user" in result:
        return result
    raise HTTPException(status_code=400, detail=result["message"])


@router.put("/update")
async def update(tenant: TenantUpdate) -> dict:
    auth_controller = AuthController()
    result = await auth_controller.update(
        tenant.email,
        tenant.business_name,
        tenant.system_name,
        tenant.email,
        tenant.password,
        tenant.phone_number,
    )
    return result


@router.delete("/delete")
async def delete(tenant: TenantDelete) -> dict:
    auth_controller = AuthController()
    result = await auth_controller.delete(tenant.id)
    return result
