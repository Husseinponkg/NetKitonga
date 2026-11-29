from bcrypt import hashpw, gensalt, checkpw

from backend.config.db import connection
from backend.utils.security import encrypt_value, decrypt_value, sanitize_string


class AuthController:
    async def register(self, business_name: str, system_name: str, email: str, password: str, phone_number: str = ""):
        conn = await connection()
        try:
            async with conn.cursor() as cursor:
                await cursor.execute(
                    "SELECT id FROM tenants WHERE email = %s",
                    (email,)
                )
                existing_user = await cursor.fetchone()

                if existing_user:
                    return {"message": "A tenant with this email already exists"}

                try:
                    hashed_password = hashpw(password.encode("utf-8"), gensalt()).decode("utf-8")
                except Exception as e:
                    return {"message": f"Password hashing failed: {str(e)}"}

                encrypted_phone = encrypt_value(phone_number) if phone_number else None
                try:
                    await cursor.execute(
                        "INSERT INTO tenants (business_name, system_name, email, password_hash, phone_number, status, subscription_status) VALUES (%s, %s, %s, %s, %s, %s, %s)",
                        (sanitize_string(business_name), sanitize_string(system_name), email, hashed_password, encrypted_phone, "pending", "trial")
                    )
                except Exception:
                    # phone_number column may not exist yet; rollback and retry without it
                    await conn.rollback()
                    try:
                        await cursor.execute(
                            "INSERT INTO tenants (business_name, system_name, email, password_hash, status, subscription_status) VALUES (%s, %s, %s, %s, %s, %s)",
                            (sanitize_string(business_name), sanitize_string(system_name), email, hashed_password, "pending", "trial")
                        )
                    except Exception as e:
                        return {"message": f"Database insert failed: {str(e)}"}

            await conn.commit()
            return {"message": "User registered successfully"}
        except Exception as e:
            return {"message": f"Registration failed: {str(e)}"}
        finally:
            await conn.close()

    async def login(self, email: str, password: str):
        conn = await connection()
        try:
            async with conn.cursor() as cursor:
                phone_number = None
                try:
                    await cursor.execute(
                        "SELECT id, email, password_hash, business_name, phone_number, status FROM tenants WHERE email = %s",
                        (email,),
                    )
                    user = await cursor.fetchone()
                    if user:
                        user_id, user_email, stored_hash, business_name, phone_number, status = user
                except Exception:
                    # phone_number column may not exist yet; retry without it
                    await cursor.execute(
                        "SELECT id, email, password_hash, business_name, status FROM tenants WHERE email = %s",
                        (email,),
                    )
                    user = await cursor.fetchone()
                    if user:
                        user_id, user_email, stored_hash, business_name, status = user

                if not user:
                    return {"message": "Invalid email or password"}

                if str(status or "").lower() != "active":
                    return {"message": "Account pending admin approval"}

                try:
                    password_valid = checkpw(password.encode("utf-8"), stored_hash.encode("utf-8"))
                except Exception:
                    return {"message": "Invalid email or password"}

                if password_valid:
                    return {
                        "message": "Login successful",
                        "user": {
                            "id": user_id,
                            "email": user_email,
                            "business_name": business_name,
                            "phone_number": decrypt_value(phone_number) if phone_number else None,
                        },
                    }

                return {"message": "Invalid email or password"}
        finally:
            await conn.close()

    async def update(self, email: str, new_business_name: str, new_system_name: str, new_email: str, new_password: str, phone_number: str = ""):
        conn = await connection()
        try:
            async with conn.cursor() as cursor:
                update_fields = []
                update_values = []

                if new_business_name:
                    update_fields.append("business_name = %s")
                    update_values.append(sanitize_string(new_business_name))
                if new_system_name:
                    update_fields.append("system_name = %s")
                    update_values.append(sanitize_string(new_system_name))
                if new_email:
                    update_fields.append("email = %s")
                    update_values.append(new_email)
                if new_password:
                    hashed_password = hashpw(new_password.encode("utf-8"), gensalt()).decode("utf-8")
                    update_fields.append("password_hash = %s")
                    update_values.append(hashed_password)
                if phone_number is not None:
                    update_fields.append("phone_number = %s")
                    update_values.append(encrypt_value(phone_number) if phone_number else None)

                if not update_fields:
                    return {"message": "No fields to update"}

                update_values.append(email)
                query = f"UPDATE tenants SET {', '.join(update_fields)} WHERE email = %s"
                await cursor.execute(query, tuple(update_values))
            await conn.commit()
            return {"message": "User updated successfully"}
        finally:
            await conn.close()

    async def delete(self, id: int):
        conn = await connection()
        try:
            async with conn.cursor() as cursor:
                await cursor.execute(
                    "DELETE FROM tenants WHERE id = %s",
                    (id,)
                )
            await conn.commit()
            return {"message": "User deleted successfully"}
        finally:
            await conn.close()

