


    -- 1. GLOBAL SYSTEM OWNER (ADMINS)
    CREATE TABLE admins (
        id SERIAL PRIMARY KEY,
        name VARCHAR(100) NOT NULL,
        email VARCHAR(150) NOT NULL UNIQUE,
        password_hash VARCHAR(255) NOT NULL,
        phone_number VARCHAR(30),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    -- 2. TENANTS (BUSINESS USERS / MULTI-TENANCY OWNER ROOT)
    CREATE TABLE tenants (
        id SERIAL PRIMARY KEY,
        business_name VARCHAR(150) NOT NULL,
        system_name VARCHAR(100) DEFAULT 'My Hotspot Billing', -- White-label name
        email VARCHAR(150) NOT NULL UNIQUE,
        password_hash VARCHAR(255) NOT NULL,
        phone_number VARCHAR(30),
        status VARCHAR(20) DEFAULT 'active',
        subscription_status VARCHAR(20) DEFAULT 'pending',
        subscription_expires_at TIMESTAMP NULL,
        subscription_reference VARCHAR(150) NULL,
        subscription_auth_token VARCHAR(255) NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    -- 3. BRANCHES (BUSINESS LOCATIONS PER TENANT)
    CREATE TABLE branches (
        id SERIAL PRIMARY KEY,
        tenant_id INT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        branch_name VARCHAR(100) NOT NULL,
        branch_location VARCHAR(255) NOT NULL,
        branch_email VARCHAR(150) NOT NULL UNIQUE,
        branch_phone VARCHAR(20) NOT NULL,
        branch_manager VARCHAR(100) NULL,
        router_username VARCHAR(100) NULL UNIQUE,
        router_password VARCHAR(255) NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    -- 4. UNIVERSAL ROUTERS (SUPPORTS MIKROTIK & RUIJIE/WIFIDOG)
    CREATE TABLE routers (

        id SERIAL PRIMARY KEY,
        tenant_id INT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        branch_id INT NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
        router_name VARCHAR(100) NOT NULL,
        
        -- Driver Type Strategy Engine
        driver_type VARCHAR(50) NOT NULL, -- 'mikrotik_radius' OR 'wifidog_http'
        
        -- MikroTik RADIUS Properties
        nas_identifier VARCHAR(100) NULL UNIQUE, -- Identifies MikroTik inside FreeRADIUS
        radius_secret VARCHAR(100) NULL,        -- Asymmetric authentication key
        
        -- Ruijie/Wifidog Properties
        gw_id VARCHAR(100) NULL UNIQUE,         -- Identifies Ruijie during HTTP Handshakes
        
        -- Shared Network Telemetry & Licensing
        mac_address VARCHAR(50) NOT NULL UNIQUE,
        ip_address INET NOT NULL,                 -- Physical router management address
        radius_client_ip INET NULL,               -- Source IP FreeRADIUS sees for RADIUS requests
        is_licensed BOOLEAN DEFAULT TRUE,        -- Enforces router addition limits
        status VARCHAR(20) DEFAULT 'offline',    -- 'online', 'offline'
        last_heartbeat_at TIMESTAMP NULL,        -- Dynamic monitoring update window
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    -- Migration for existing databases missing router columns
    -- Run these if your database was created from an older schema:
    -- ALTER TABLE routers ADD COLUMN IF NOT EXISTS branch_id INT REFERENCES branches(id) ON DELETE CASCADE;
    -- ALTER TABLE routers ADD COLUMN IF NOT EXISTS ip_address INET;
    -- ALTER TABLE routers ADD COLUMN IF NOT EXISTS radius_client_ip INET;
    -- ALTER TABLE routers ADD COLUMN IF NOT EXISTS is_licensed BOOLEAN DEFAULT TRUE;
    -- ALTER TABLE routers ADD COLUMN IF NOT EXISTS last_heartbeat_at TIMESTAMP NULL;

    -- 5. PACKAGES (TENANT CUSTOM INTERNET BUNDLES)
    CREATE TABLE packages (
        id SERIAL PRIMARY KEY,
        tenant_id INT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        package_name VARCHAR(100) NOT NULL,
        price DECIMAL(10, 2) NOT NULL,
        duration_seconds INT NOT NULL,           -- Access window (e.g. 3600 for 1 hour)
        data_quota_bytes BIGINT DEFAULT 0,       -- 0 means completely Unlimited
        
        -- MikroTik Rate Limits (Sent via RADIUS Attributes)
        mikrotik_rate_limit VARCHAR(50) NULL,    -- Example: '5M/2M' (Down/Up)
        
        -- Ruijie / Wifidog Rate Limits (Sent via HTTP XML Response Payload)
        wifidog_max_down_bandwidth INT NULL,     -- Bytes per second speed ceiling
        wifidog_max_up_bandwidth INT NULL,       -- Bytes per second speed ceiling
        
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    ALTER TABLE  packages ADD COLUMN  description VARCHAR(100);
    ALTER TABLE packages ADD COLUMN status VARCHAR(20) DEFAULT 'active';

    -- 5b. VOUCHERS (TENANT PACKAGE ACCESS CODES)
    CREATE TABLE IF NOT EXISTS vouchers (
        id SERIAL PRIMARY KEY,
        tenant_id INT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        package_id INT NOT NULL REFERENCES packages(id) ON DELETE RESTRICT,
        code VARCHAR(32) NOT NULL UNIQUE,
        status VARCHAR(20) NOT NULL DEFAULT 'unused',
        expires_at TIMESTAMP NULL,
        redeemed_at TIMESTAMP NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_vouchers_tenant_id ON vouchers(tenant_id);
    -- 6. BUYERS (END-CONSUMERS DISCOVERED AT PORTAL)
    CREATE TABLE buyers (
        id SERIAL PRIMARY KEY,
        tenant_id INT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        buyer_mac VARCHAR(50) NOT NULL,          -- Identifies device block downstream
        phone_number VARCHAR(30) NULL,           -- Saved consumer phone number
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (tenant_id, buyer_mac)            -- Scope isolation parameter
    );

    -- 7. PAYMENTS (FINANCIAL & ROUTER ROUTING MAP)
    CREATE TABLE payments (
        id SERIAL PRIMARY KEY,
        tenant_id INT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        branch_id INT NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
        router_id INT NOT NULL REFERENCES routers(id) ON DELETE CASCADE,
        package_id INT NOT NULL REFERENCES packages(id) ON DELETE RESTRICT,
        buyer_id INT NOT NULL REFERENCES buyers(id) ON DELETE CASCADE,
        
        amount DECIMAL(10, 2) NOT NULL,
        payment_gateway VARCHAR(50) NOT NULL,    -- 'M-Pesa', 'Stripe', 'Tigo-Pesa'
        gateway_reference VARCHAR(150) NOT NULL UNIQUE, -- Prevents duplicate checkouts
        status VARCHAR(30) DEFAULT 'pending',    -- 'pending', 'completed', 'failed'
        
        -- Network Unlock Mechanism Token
        auth_token VARCHAR(255) NOT NULL UNIQUE, -- Sent back to clear login blocks
        pg_transaction_id VARCHAR(255) NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    -- 8. ACTIVE SESSIONS (REAL-TIME LIVE ONLINE CONNECTIONS)
    CREATE TABLE active_sessions (
        id SERIAL PRIMARY KEY,
        tenant_id INT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        router_id INT NOT NULL REFERENCES routers(id) ON DELETE CASCADE,
        buyer_id INT NOT NULL REFERENCES buyers(id) ON DELETE CASCADE,
        payment_id INT NULL REFERENCES payments(id) ON DELETE CASCADE,
        
        session_id VARCHAR(150) NOT NULL UNIQUE, -- RADIUS Acct-Session-Id or Wifidog Token
        assigned_ip VARCHAR(45) NOT NULL,
        bytes_uploaded BIGINT DEFAULT 0,
        bytes_downloaded BIGINT DEFAULT 0,
        
        start_time TIMESTAMP NOT NULL,
        expiration_time TIMESTAMP NOT NULL,
        status VARCHAR(30) DEFAULT 'active'      -- 'active', 'terminated'
    );

    -- 8b. OMADA CLIENT SESSIONS (OMADA CONTROLLER SESSION CONTEXT)
    CREATE TABLE IF NOT EXISTS omada_client_sessions (
        id SERIAL PRIMARY KEY,
        session_id VARCHAR(150) NOT NULL,
        client_mac VARCHAR(50) NOT NULL,
        site VARCHAR(100) NOT NULL,
        ssid_name VARCHAR(100) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (session_id)
    );
    CREATE INDEX IF NOT EXISTS idx_omada_client_sessions_session_id ON omada_client_sessions(session_id);
    CREATE INDEX IF NOT EXISTS idx_omada_client_sessions_client_mac ON omada_client_sessions(client_mac);

    -- 9. TENANT WALLETS (LEDGER TRACKING FINANCIAL ENTITIES)
    CREATE TABLE tenant_wallets (
        id SERIAL PRIMARY KEY,
        tenant_id INT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE UNIQUE,
        total_earned DECIMAL(12, 2) DEFAULT 0.00,
        total_withdrawn DECIMAL(12, 2) DEFAULT 0.00,
        current_balance DECIMAL(12, 2) DEFAULT 0.00,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    -- 10. WITHDRAWALS (MOBILE MONEY CASHOUT REQUESTS)
    CREATE TABLE withdrawals (
        id SERIAL PRIMARY KEY,
        tenant_id INT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        wallet_id INT NOT NULL REFERENCES tenant_wallets(id) ON DELETE CASCADE,
        
        amount DECIMAL(10, 2) NOT NULL,
        commission DECIMAL(10, 2) DEFAULT 0.00,
        system_commission_amount DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
        azampay_fee_amount DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
        mobile_money_number VARCHAR(30) NOT NULL,
        payout_provider VARCHAR(50) NOT NULL,    -- 'Vodacom M-Pesa', 'AirtelMoney'
        transaction_reference VARCHAR(150) NULL, -- Cleared by Admin on execution
        status VARCHAR(30) DEFAULT 'pending',    -- 'pending', 'approved', 'rejected'
        
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    -- 11. SYSTEM LOGS (ADMIN MONITORING)
    CREATE TABLE IF NOT EXISTS system_logs (
        id SERIAL PRIMARY KEY,
        tenant_id INT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        action VARCHAR(150) NOT NULL,
        entity_type VARCHAR(100) NOT NULL,
        entity_id INT NULL,
        metadata JSONB NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_system_logs_tenant_id ON system_logs(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_system_logs_created_at ON system_logs(created_at);


    -- 13. SUBSCRIPTIONS (TENANT SAAS SUBSCRIPTIONS)

    CREATE TABLE IF NOT EXISTS subscriptions (
        id SERIAL PRIMARY KEY,

        tenant_id INT NOT NULL
            REFERENCES tenants(id) ON DELETE CASCADE,

        plan_id INT NOT NULL
            REFERENCES subscription_plans(id) ON DELETE RESTRICT,

        status VARCHAR(20) NOT NULL DEFAULT 'pending',
        -- pending, active, expired, cancelled, suspended

        billing_cycle VARCHAR(20) NOT NULL DEFAULT 'monthly',

        amount DECIMAL(12, 2) NOT NULL,

        starts_at TIMESTAMP NULL,
        expires_at TIMESTAMP NULL,

        trial_ends_at TIMESTAMP NULL,
        cancelled_at TIMESTAMP NULL,

        auto_renew BOOLEAN NOT NULL DEFAULT FALSE,

        payment_reference VARCHAR(150) NULL UNIQUE,

        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

        CONSTRAINT chk_subscription_amount
            CHECK (amount >= 0),

        CONSTRAINT chk_subscription_status
            CHECK (
                status IN (
                    'pending',
                    'active',
                    'expired',
                    'cancelled',
                    'suspended'
                )
            ),

        CONSTRAINT chk_subscription_billing_cycle
            CHECK (billing_cycle IN ('monthly', 'quarterly', 'yearly')),

        CONSTRAINT chk_subscription_dates
            CHECK (
                expires_at IS NULL
                OR starts_at IS NULL
                OR expires_at > starts_at
            )
    );
    CREATE INDEX IF NOT EXISTS idx_subscriptions_tenant_id
        ON subscriptions(tenant_id);

    CREATE INDEX IF NOT EXISTS idx_subscriptions_plan_id
        ON subscriptions(plan_id);

    CREATE INDEX IF NOT EXISTS idx_subscriptions_status
        ON subscriptions(status);

    CREATE INDEX IF NOT EXISTS idx_subscriptions_expiration
        ON subscriptions(expires_at);

    CREATE INDEX IF NOT EXISTS idx_subscriptions_tenant_status
        ON subscriptions(tenant_id, status);

    CREATE TABLE IF NOT EXISTS subscription_payments (
        id SERIAL PRIMARY KEY,
        tenant_id INT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        amount DECIMAL(12, 2) NOT NULL CHECK (amount >= 0),
        payment_reference VARCHAR(150) NOT NULL UNIQUE,
        status VARCHAR(20) NOT NULL DEFAULT 'pending'
            CHECK (status IN ('pending', 'completed', 'failed')),
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        paid_at TIMESTAMP NULL
    );
    CREATE INDEX IF NOT EXISTS idx_subscription_payments_status
        ON subscription_payments(status);

    CREATE TABLE IF NOT EXISTS system_cashouts (
        id SERIAL PRIMARY KEY,
        admin_id INT NULL REFERENCES admins(id) ON DELETE SET NULL,
        gross_amount NUMERIC(12, 2) NOT NULL CHECK (gross_amount > 0),
        fee_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (fee_amount >= 0),
        net_amount NUMERIC(12, 2) NOT NULL CHECK (net_amount > 0),
        recipient_number VARCHAR(30) NOT NULL,
        payout_provider VARCHAR(50) NOT NULL,
        external_reference VARCHAR(150) NOT NULL UNIQUE,
        transaction_reference VARCHAR(150) NULL UNIQUE,
        status VARCHAR(20) NOT NULL DEFAULT 'pending'
            CHECK (status IN ('pending', 'completed', 'failed')),
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        completed_at TIMESTAMP NULL,
        CHECK (gross_amount = fee_amount + net_amount)
    );
    CREATE INDEX IF NOT EXISTS idx_system_cashouts_status
        ON system_cashouts(status);
    CREATE INDEX IF NOT EXISTS idx_system_cashouts_created_at
        ON system_cashouts(created_at);

    DO $$
    BEGIN
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'netkitonga_user') THEN
            EXECUTE 'GRANT SELECT, INSERT, UPDATE ON system_cashouts TO netkitonga_user';
            EXECUTE 'GRANT USAGE, SELECT ON SEQUENCE system_cashouts_id_seq TO netkitonga_user';
            EXECUTE 'GRANT SELECT, INSERT, UPDATE ON subscription_payments TO netkitonga_user';
            EXECUTE 'GRANT USAGE, SELECT ON SEQUENCE subscription_payments_id_seq TO netkitonga_user';
        END IF;
    END $$;

    -- TP-LINK EAP225 ADDON TABLE
    CREATE TABLE IF NOT EXISTS tplink (
        id SERIAL PRIMARY KEY,
        tenant_id INT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        branch_id INT NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
        router_id INT NOT NULL REFERENCES routers(id) ON DELETE CASCADE,
        device_name VARCHAR(100) NOT NULL,
        mac_address VARCHAR(50) NOT NULL,
        ip_address INET NOT NULL,
        nas_identifier VARCHAR(100) NULL,
        radius_secret VARCHAR(100) NULL,
        portal_url VARCHAR(255) NULL,
        status VARCHAR(20) DEFAULT 'offline',
        last_heartbeat_at TIMESTAMP NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (tenant_id, mac_address)
    );
    CREATE INDEX IF NOT EXISTS idx_tplink_tenant_id ON tplink(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_tplink_router_id ON tplink(router_id);

    -- 25. SMS LOG (TENANT BULK SMS HISTORY)
    CREATE TABLE sms_logs (
        id SERIAL PRIMARY KEY,
        tenant_id INT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        phone_number VARCHAR(30) NOT NULL,
        message TEXT NOT NULL,
        cost_per_sms NUMERIC(10,2) DEFAULT 16,
        sell_price NUMERIC(10,2) DEFAULT 20,
        status VARCHAR(20) DEFAULT 'sent',
        reference VARCHAR(100),
        sent_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    -- 26. SMS CREDITS (TENANT SMS BALANCE)
    CREATE TABLE sms_credits (
        tenant_id INT PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
        balance INT NOT NULL DEFAULT 0,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    -- 27. SMS PURCHASES (AZAMPAY CHECKOUT TRACKING)
    CREATE TABLE sms_purchases (
        id SERIAL PRIMARY KEY,
        tenant_id INT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        phone_number VARCHAR(30) NOT NULL,
        amount NUMERIC(10,2) NOT NULL,
        sms_count INT NOT NULL,
        gateway_reference VARCHAR(150),
        status VARCHAR(20) DEFAULT 'pending',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
