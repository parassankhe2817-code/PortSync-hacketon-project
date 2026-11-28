-- PortSync database schema (PostgreSQL)
-- Converted from the supplied PostgreSQL source of truth.
-- Only additive idempotency clauses (IF NOT EXISTS / OR REPLACE) were added;
-- table names, columns, keys, constraints, indexes, views and seed rows are unchanged.

CREATE TABLE IF NOT EXISTS app_user (
    user_id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    full_name VARCHAR(100) NOT NULL,
    email VARCHAR(150) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(30) NOT NULL DEFAULT 'OPERATOR' CHECK (role IN ('ADMIN','PORT_MANAGER','OPERATOR')),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);


CREATE TABLE IF NOT EXISTS ship (
    ship_id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ship_name VARCHAR(120) NOT NULL,
    imo_number VARCHAR(20) NOT NULL UNIQUE,
    ship_type VARCHAR(30) NOT NULL CHECK (ship_type IN ('CONTAINER','CARGO','TANKER','BULK','OTHER')),
    length_m DECIMAL(8,2) NOT NULL,
    draft_m DECIMAL(6,2) NOT NULL,
    cargo_capacity_teu INT NOT NULL DEFAULT 0,
    priority VARCHAR(30) NOT NULL DEFAULT 'NORMAL' CHECK (priority IN ('LOW','NORMAL','HIGH','URGENT')),
    arrival_time TIMESTAMP,
    estimated_departure TIMESTAMP,
    actual_departure TIMESTAMP,
    status VARCHAR(30) NOT NULL DEFAULT 'EXPECTED' CHECK (status IN ('EXPECTED','WAITING','DOCKED','OPERATING','DEPARTED')),
    CHECK (length_m > 0),
    CHECK (draft_m > 0),
    CHECK (cargo_capacity_teu >= 0)
);


CREATE TABLE IF NOT EXISTS dock (
    dock_id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    dock_name VARCHAR(80) NOT NULL UNIQUE,
    location_description VARCHAR(150),
    max_ship_length_m DECIMAL(8,2) NOT NULL,
    max_depth_m DECIMAL(6,2) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'AVAILABLE' CHECK (status IN ('AVAILABLE','OCCUPIED','MAINTENANCE','INACTIVE')),
    CHECK (max_ship_length_m > 0),
    CHECK (max_depth_m > 0)
);


CREATE TABLE IF NOT EXISTS berth_assignment (
    berth_assignment_id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ship_id INT NOT NULL,
    dock_id INT NOT NULL,
    planned_start TIMESTAMP NOT NULL,
    planned_end TIMESTAMP NOT NULL,
    actual_start TIMESTAMP,
    actual_end TIMESTAMP,
    status VARCHAR(30) NOT NULL DEFAULT 'PLANNED' CHECK (status IN ('PLANNED','ACTIVE','COMPLETED','CANCELLED')),
    CONSTRAINT fk_berth_ship FOREIGN KEY (ship_id) REFERENCES ship(ship_id),
    CONSTRAINT fk_berth_dock FOREIGN KEY (dock_id) REFERENCES dock(dock_id),
    CHECK (planned_end > planned_start)
);
CREATE INDEX IF NOT EXISTS idx_berth_dock_time ON berth_assignment (dock_id, planned_start, planned_end);
CREATE INDEX IF NOT EXISTS idx_berth_ship ON berth_assignment (ship_id);

CREATE TABLE IF NOT EXISTS equipment (
    equipment_id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    equipment_code VARCHAR(30) NOT NULL UNIQUE,
    equipment_name VARCHAR(100) NOT NULL,
    equipment_type VARCHAR(30) NOT NULL CHECK (equipment_type IN ('CRANE','VEHICLE')),
    location_description VARCHAR(150),
    health_score DECIMAL(5,2) NOT NULL DEFAULT 100.00,
    status VARCHAR(30) NOT NULL DEFAULT 'AVAILABLE' CHECK (status IN ('AVAILABLE','BUSY','MAINTENANCE','OUT_OF_SERVICE')),
    last_maintenance DATE,
    CHECK (health_score BETWEEN 0 AND 100)
);


CREATE TABLE IF NOT EXISTS crane (
    equipment_id INT PRIMARY KEY,
    dock_id INT,
    lifting_capacity_tonnes DECIMAL(8,2) NOT NULL,
    crane_kind VARCHAR(30) NOT NULL DEFAULT 'OTHER' CHECK (crane_kind IN ('SHIP_TO_SHORE','RUBBER_TYRED_GANTRY','MOBILE','OTHER')),
    CONSTRAINT fk_crane_equipment FOREIGN KEY (equipment_id) REFERENCES equipment(equipment_id),
    CONSTRAINT fk_crane_dock FOREIGN KEY (dock_id) REFERENCES dock(dock_id),
    CHECK (lifting_capacity_tonnes > 0)
);


CREATE TABLE IF NOT EXISTS vehicle (
    equipment_id INT PRIMARY KEY,
    vehicle_number VARCHAR(30) NOT NULL UNIQUE,
    vehicle_kind VARCHAR(30) NOT NULL DEFAULT 'TRUCK' CHECK (vehicle_kind IN ('TRUCK','FORKLIFT','YARD_TRACTOR','OTHER')),
    load_capacity_tonnes DECIMAL(8,2) NOT NULL,
    fuel_level_percent DECIMAL(5,2) NOT NULL DEFAULT 100.00,
    CONSTRAINT fk_vehicle_equipment FOREIGN KEY (equipment_id) REFERENCES equipment(equipment_id),
    CHECK (load_capacity_tonnes > 0),
    CHECK (fuel_level_percent BETWEEN 0 AND 100)
);


CREATE TABLE IF NOT EXISTS driver (
    driver_id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    driver_name VARCHAR(100) NOT NULL,
    phone VARCHAR(20) NOT NULL UNIQUE,
    license_number VARCHAR(40) NOT NULL UNIQUE,
    duty_status VARCHAR(30) NOT NULL DEFAULT 'AVAILABLE' CHECK (duty_status IN ('AVAILABLE','ASSIGNED','OFF_DUTY')),
    shift_start TIME,
    shift_end TIME
);


CREATE TABLE IF NOT EXISTS warehouse (
    warehouse_id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    warehouse_name VARCHAR(100) NOT NULL UNIQUE,
    location_description VARCHAR(150),
    total_capacity_teu INT NOT NULL,
    occupied_capacity_teu INT NOT NULL DEFAULT 0,
    status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','FULL','MAINTENANCE','INACTIVE')),
    CHECK (total_capacity_teu >= 0),
    CHECK (occupied_capacity_teu >= 0),
    CHECK (occupied_capacity_teu <= total_capacity_teu)
);


CREATE TABLE IF NOT EXISTS container (
    container_id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    container_number VARCHAR(20) NOT NULL UNIQUE,
    ship_id INT,
    warehouse_id INT,
    container_size VARCHAR(30) NOT NULL DEFAULT '20FT' CHECK (container_size IN ('20FT','40FT','45FT')),
    container_type VARCHAR(30) NOT NULL DEFAULT 'GENERAL' CHECK (container_type IN ('GENERAL','REFRIGERATED','HAZARDOUS','OPEN_TOP','OTHER')),
    weight_tonnes DECIMAL(8,2) NOT NULL,
    priority VARCHAR(30) NOT NULL DEFAULT 'NORMAL' CHECK (priority IN ('LOW','NORMAL','HIGH','URGENT')),
    current_location VARCHAR(150),
    status VARCHAR(30) NOT NULL DEFAULT 'ON_SHIP' CHECK (status IN ('ON_SHIP','IN_YARD','IN_WAREHOUSE','IN_TRANSIT','DELIVERED','ON_HOLD')),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_container_ship FOREIGN KEY (ship_id) REFERENCES ship(ship_id),
    CONSTRAINT fk_container_warehouse FOREIGN KEY (warehouse_id) REFERENCES warehouse(warehouse_id),
    CHECK (weight_tonnes > 0)
);
CREATE INDEX IF NOT EXISTS idx_container_status ON container (status);
CREATE INDEX IF NOT EXISTS idx_container_ship ON container (ship_id);
CREATE INDEX IF NOT EXISTS idx_container_warehouse ON container (warehouse_id);


CREATE TABLE IF NOT EXISTS port_operation (
    operation_id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ship_id INT NOT NULL,
    container_id INT,
    operation_type VARCHAR(30) NOT NULL CHECK (operation_type IN ('UNLOADING','LOADING','YARD_TRANSFER','INSPECTION','OTHER')),
    description VARCHAR(255),
    scheduled_start TIMESTAMP,
    scheduled_end TIMESTAMP,
    actual_start TIMESTAMP,
    actual_end TIMESTAMP,
    status VARCHAR(30) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','IN_PROGRESS','COMPLETED','DELAYED','CANCELLED')),
    CONSTRAINT fk_operation_ship FOREIGN KEY (ship_id) REFERENCES ship(ship_id),
    CONSTRAINT fk_operation_container FOREIGN KEY (container_id) REFERENCES container(container_id)
);
CREATE INDEX IF NOT EXISTS idx_operation_status ON port_operation (status);
CREATE INDEX IF NOT EXISTS idx_operation_ship ON port_operation (ship_id);


CREATE TABLE IF NOT EXISTS resource_assignment (
    assignment_id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    operation_id INT NOT NULL,
    equipment_id INT NOT NULL,
    driver_id INT,
    assigned_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    released_at TIMESTAMP,
    allocation_score DECIMAL(6,2),
    status VARCHAR(30) NOT NULL DEFAULT 'ASSIGNED' CHECK (status IN ('ASSIGNED','ACTIVE','COMPLETED','CANCELLED','REASSIGNED')),
    CONSTRAINT fk_assignment_operation FOREIGN KEY (operation_id) REFERENCES port_operation(operation_id),
    CONSTRAINT fk_assignment_equipment FOREIGN KEY (equipment_id) REFERENCES equipment(equipment_id),
    CONSTRAINT fk_assignment_driver FOREIGN KEY (driver_id) REFERENCES driver(driver_id),
    CHECK (allocation_score IS NULL OR allocation_score BETWEEN 0 AND 100)
);
CREATE INDEX IF NOT EXISTS idx_assignment_equipment_status ON resource_assignment (equipment_id, status);
CREATE INDEX IF NOT EXISTS idx_assignment_operation ON resource_assignment (operation_id);


CREATE TABLE IF NOT EXISTS dispatch (
    dispatch_id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    vehicle_id INT NOT NULL,
    driver_id INT NOT NULL,
    destination VARCHAR(200) NOT NULL,
    dispatch_time TIMESTAMP,
    expected_delivery TIMESTAMP,
    actual_delivery TIMESTAMP,
    status VARCHAR(30) NOT NULL DEFAULT 'PLANNED' CHECK (status IN ('PLANNED','IN_TRANSIT','DELIVERED','DELAYED','CANCELLED')),
    CONSTRAINT fk_dispatch_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicle(equipment_id),
    CONSTRAINT fk_dispatch_driver FOREIGN KEY (driver_id) REFERENCES driver(driver_id)
);
CREATE INDEX IF NOT EXISTS idx_dispatch_status ON dispatch (status);

-- A dispatch can carry one or more containers
CREATE TABLE IF NOT EXISTS dispatch_container (
    dispatch_id INT NOT NULL,
    container_id INT NOT NULL,
    PRIMARY KEY (dispatch_id, container_id),
    CONSTRAINT fk_dc_dispatch FOREIGN KEY (dispatch_id) REFERENCES dispatch(dispatch_id),
    CONSTRAINT fk_dc_container FOREIGN KEY (container_id) REFERENCES container(container_id)
);


CREATE TABLE IF NOT EXISTS container_event (
    event_id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    container_id INT NOT NULL,
    event_type VARCHAR(30) NOT NULL CHECK (event_type IN ('ARRIVED','UNLOADED','MOVED','STORED','LOADED','DISPATCHED','DELIVERED','INSPECTED','STATUS_CHANGED')),
    previous_location VARCHAR(150),
    new_location VARCHAR(150),
    event_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    remarks VARCHAR(255),
    CONSTRAINT fk_event_container FOREIGN KEY (container_id) REFERENCES container(container_id)
);
CREATE INDEX IF NOT EXISTS idx_event_container_time ON container_event (container_id, event_time);

-- 15. Maintenance history for any equipment
CREATE TABLE IF NOT EXISTS maintenance (
    maintenance_id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    equipment_id INT NOT NULL,
    issue_description VARCHAR(255) NOT NULL,
    reported_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    repair_start TIMESTAMP,
    repair_end TIMESTAMP,
    status VARCHAR(30) NOT NULL DEFAULT 'REPORTED' CHECK (status IN ('REPORTED','IN_PROGRESS','COMPLETED','CANCELLED')),
    CONSTRAINT fk_maintenance_equipment FOREIGN KEY (equipment_id) REFERENCES equipment(equipment_id)
);
CREATE INDEX IF NOT EXISTS idx_maintenance_equipment_status ON maintenance (equipment_id, status);

-- 16. Alerts shown on the PortSync dashboard
CREATE TABLE IF NOT EXISTS alert (
    alert_id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    alert_type VARCHAR(30) NOT NULL CHECK (alert_type IN ('RESOURCE_FAILURE','LOW_FUEL','LOW_CAPACITY','SHIP_DELAY','CONTAINER_DELAY','SYSTEM')),
    message VARCHAR(500) NOT NULL,
    severity VARCHAR(30) NOT NULL DEFAULT 'INFO' CHECK (severity IN ('INFO','WARNING','CRITICAL')),
    equipment_id INT,
    ship_id INT,
    container_id INT,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    status VARCHAR(30) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','ACKNOWLEDGED','RESOLVED')),
    acknowledged_by INT,
    CONSTRAINT fk_alert_equipment FOREIGN KEY (equipment_id) REFERENCES equipment(equipment_id),
    CONSTRAINT fk_alert_ship FOREIGN KEY (ship_id) REFERENCES ship(ship_id),
    CONSTRAINT fk_alert_container FOREIGN KEY (container_id) REFERENCES container(container_id),
    CONSTRAINT fk_alert_user FOREIGN KEY (acknowledged_by) REFERENCES app_user(user_id)
);
CREATE INDEX IF NOT EXISTS idx_alert_status_severity ON alert (status, severity);

-- 17. What-if simulation history (e.g. crane failure and replacement recommendation)
CREATE TABLE IF NOT EXISTS simulation_log (
    simulation_id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    simulation_type VARCHAR(30) NOT NULL CHECK (simulation_type IN ('CRANE_FAILURE','VEHICLE_FAILURE','DOCK_CLOSURE','DELAY_SCENARIO','OTHER')),
    affected_equipment_id INT,
    affected_dock_id INT,
    scenario_description VARCHAR(500) NOT NULL,
    recommended_action VARCHAR(500),
    estimated_delay_minutes INT,
    simulation_result JSON,
    status VARCHAR(30) NOT NULL DEFAULT 'CREATED' CHECK (status IN ('CREATED','REVIEWED','APPROVED','REJECTED')),
    created_by INT,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_sim_equipment FOREIGN KEY (affected_equipment_id) REFERENCES equipment(equipment_id),
    CONSTRAINT fk_sim_dock FOREIGN KEY (affected_dock_id) REFERENCES dock(dock_id),
    CONSTRAINT fk_sim_user FOREIGN KEY (created_by) REFERENCES app_user(user_id),
    CHECK (estimated_delay_minutes IS NULL OR estimated_delay_minutes >= 0)
);
CREATE INDEX IF NOT EXISTS idx_simulation_created ON simulation_log (created_at);

-- Helpful dashboard views
CREATE OR REPLACE VIEW v_container_status AS
SELECT
    c.container_id,
    c.container_number,
    c.container_size,
    c.container_type,
    c.status AS container_status,
    c.current_location,
    s.ship_name,
    w.warehouse_name
FROM container c
LEFT JOIN ship s ON c.ship_id = s.ship_id
LEFT JOIN warehouse w ON c.warehouse_id = w.warehouse_id;

CREATE OR REPLACE VIEW v_resource_availability AS
SELECT
    e.equipment_id,
    e.equipment_code,
    e.equipment_name,
    e.equipment_type,
    e.status,
    e.health_score,
    CASE
      WHEN e.status = 'AVAILABLE' AND e.health_score >= 60 THEN 'READY'
      WHEN e.status = 'MAINTENANCE' OR e.status = 'OUT_OF_SERVICE' THEN 'UNAVAILABLE'
      ELSE 'CHECK'
    END AS availability_label
FROM equipment e;

-- SAMPLE DATA ------------------------------------------------------------

INSERT INTO app_user (full_name, email, password_hash, role) VALUES
('Port Administrator', 'admin@portsync.local', 'REPLACE_WITH_HASH', 'ADMIN'),
('Operations Manager', 'manager@portsync.local', 'REPLACE_WITH_HASH', 'PORT_MANAGER');

INSERT INTO ship
(ship_name, imo_number, ship_type, length_m, draft_m, cargo_capacity_teu, priority, arrival_time, estimated_departure, status)
VALUES
('MV Ocean Star', 'IMO9001001', 'CONTAINER', 280.00, 12.50, 8000, 'HIGH', NOW(), NOW() + INTERVAL '2 days', 'WAITING'),
('MV Blue Horizon', 'IMO9001002', 'CARGO', 210.00, 9.20, 2500, 'NORMAL', NOW() + INTERVAL '3 hours', NOW() + INTERVAL '2 days', 'EXPECTED');

INSERT INTO dock (dock_name, location_description, max_ship_length_m, max_depth_m, status) VALUES
('Dock A', 'North container terminal', 320.00, 15.00, 'AVAILABLE'),
('Dock B', 'South cargo terminal', 240.00, 11.00, 'AVAILABLE'),
('Dock C', 'Maintenance-side berth', 180.00, 8.00, 'MAINTENANCE');

INSERT INTO berth_assignment (ship_id, dock_id, planned_start, planned_end, status) VALUES
(1, 1, NOW(), NOW() + INTERVAL '2 days', 'PLANNED');

INSERT INTO equipment (equipment_code, equipment_name, equipment_type, location_description, health_score, status, last_maintenance) VALUES
('CR-101', 'Gantry Crane 101', 'CRANE', 'Dock A', 92.00, 'AVAILABLE', CURRENT_DATE - 20),
('CR-102', 'Gantry Crane 102', 'CRANE', 'Dock A', 97.00, 'AVAILABLE', CURRENT_DATE - 10),
('TR-201', 'Terminal Truck 201', 'VEHICLE', 'Yard 1', 88.00, 'AVAILABLE', CURRENT_DATE - 15),
('TR-202', 'Terminal Truck 202', 'VEHICLE', 'Yard 2', 45.00, 'MAINTENANCE', CURRENT_DATE - 90);

INSERT INTO crane (equipment_id, dock_id, lifting_capacity_tonnes, crane_kind) VALUES
(1, 1, 65.00, 'SHIP_TO_SHORE'),
(2, 1, 70.00, 'SHIP_TO_SHORE');

INSERT INTO vehicle (equipment_id, vehicle_number, vehicle_kind, load_capacity_tonnes, fuel_level_percent) VALUES
(3, 'PORT-TRUCK-201', 'TRUCK', 35.00, 82.00),
(4, 'PORT-TRUCK-202', 'TRUCK', 25.00, 20.00);

INSERT INTO driver (driver_name, phone, license_number, duty_status, shift_start, shift_end) VALUES
('Aarav Patil', '9000000001', 'MH-DRV-1001', 'AVAILABLE', '08:00:00', '20:00:00'),
('Riya Shah', '9000000002', 'MH-DRV-1002', 'AVAILABLE', '08:00:00', '20:00:00');

INSERT INTO warehouse (warehouse_name, location_description, total_capacity_teu, occupied_capacity_teu, status) VALUES
('Warehouse W1', 'Central storage yard', 5000, 2100, 'ACTIVE'),
('Warehouse W2', 'East storage yard', 3000, 2800, 'ACTIVE');

INSERT INTO container
(container_number, ship_id, warehouse_id, container_size, container_type, weight_tonnes, priority, current_location, status)
VALUES
('MSCU1234567', 1, NULL, '40FT', 'GENERAL', 18.50, 'HIGH', 'MV Ocean Star', 'ON_SHIP'),
('TGHU7654321', 1, 1, '20FT', 'REFRIGERATED', 12.00, 'NORMAL', 'Warehouse W1', 'IN_WAREHOUSE'),
('OOLU1112233', 2, 2, '40FT', 'GENERAL', 20.00, 'NORMAL', 'Warehouse W2', 'IN_WAREHOUSE');

INSERT INTO port_operation
(ship_id, container_id, operation_type, description, scheduled_start, scheduled_end, status)
VALUES
(1, 1, 'UNLOADING', 'Unload container MSCU1234567 from MV Ocean Star', NOW(), NOW() + INTERVAL '3 hours', 'PENDING'),
(1, 2, 'INSPECTION', 'Inspect refrigerated container TGHU7654321', NOW(), NOW() + INTERVAL '1 hour', 'PENDING');

INSERT INTO resource_assignment (operation_id, equipment_id, driver_id, allocation_score, status) VALUES
(1, 1, NULL, 94.50, 'ASSIGNED'),
(1, 3, 1, 89.00, 'ASSIGNED');

INSERT INTO dispatch (vehicle_id, driver_id, destination, dispatch_time, expected_delivery, status) VALUES
(3, 1, 'Mumbai Distribution Centre', NOW() + INTERVAL '4 hours', NOW() + INTERVAL '6 hours', 'PLANNED');

INSERT INTO dispatch_container (dispatch_id, container_id) VALUES (1, 2);

INSERT INTO container_event (container_id, event_type, previous_location, new_location, remarks) VALUES
(1, 'ARRIVED', 'Open sea', 'Port approach', 'Ship arrival registered'),
(2, 'STORED', 'Dock A', 'Warehouse W1', 'Container moved to storage');

INSERT INTO maintenance (equipment_id, issue_description, status) VALUES
(4, 'Low engine performance; vehicle held for inspection', 'IN_PROGRESS');

INSERT INTO alert (alert_type, message, severity, equipment_id, status) VALUES
('LOW_FUEL', 'Terminal Truck 202 has fuel below the operating threshold.', 'WARNING', 4, 'OPEN');

INSERT INTO simulation_log
(simulation_type, affected_equipment_id, scenario_description, recommended_action, estimated_delay_minutes, simulation_result, status, created_by)
VALUES
('CRANE_FAILURE', 1, 'Simulate failure of Gantry Crane 101 during unloading.', 'Temporarily assign Gantry Crane 102 after checking its availability and capacity.', 25,
 json_build_object('alternative_equipment_code', 'CR-102', 'recommendation_only', TRUE), 'CREATED', 1);
