import os

def write_file(path, content):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        f.write(content)

# config.php.example
write_file('api/config.php.example', """<?php
define('DB_HOST', 'localhost');
define('DB_USER', 'root');
define('DB_PASS', '');
define('DB_NAME', 'techzone_db');

define('PAYHERE_MERCHANT_ID', '1234567');
define('PAYHERE_SECRET', 'YOUR_PAYHERE_SECRET');
define('PAYMENT_MODE', 'sandbox'); // sandbox or production
""")

# db.php
write_file('api/db.php', """<?php
if (!file_exists(__DIR__ . '/config.php')) {
    http_response_code(500);
    echo json_encode(['error' => 'Database configuration missing']);
    exit;
}
require_once __DIR__ . '/config.php';

try {
    $pdo = new PDO("mysql:host=" . DB_HOST . ";dbname=" . DB_NAME . ";charset=utf8mb4", DB_USER, DB_PASS);
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
} catch (PDOException $e) {
    http_response_code(500);
    echo json_encode(['error' => 'Database connection failed']);
    exit;
}

function jsonResponse($data, $statusCode = 200) {
    http_response_code($statusCode);
    header('Content-Type: application/json');
    echo json_encode($data);
    exit;
}

function checkAuth() {
    session_start();
    if (!isset($_SESSION['admin_id'])) {
        jsonResponse(['error' => 'Unauthorized'], 401);
    }
}
""")

# auth.php
write_file('api/auth.php', """<?php
require_once __DIR__ . '/db.php';

session_start();
$action = $_GET['action'] ?? '';

if ($_SERVER['REQUEST_METHOD'] === 'POST' && $action === 'login') {
    $data = json_decode(file_get_contents('php://input'), true);
    $username = $data['username'] ?? '';
    $password = $data['password'] ?? '';

    $stmt = $pdo->prepare('SELECT id, password_hash FROM admin_users WHERE username = ?');
    $stmt->execute([$username]);
    $user = $stmt->fetch();

    if ($user && password_verify($password, $user['password_hash'])) {
        session_regenerate_id(true);
        $_SESSION['admin_id'] = $user['id'];
        jsonResponse(['success' => true]);
    } else {
        jsonResponse(['error' => 'Invalid credentials'], 401);
    }
} elseif ($_SERVER['REQUEST_METHOD'] === 'POST' && $action === 'logout') {
    session_destroy();
    jsonResponse(['success' => true]);
} elseif ($_SERVER['REQUEST_METHOD'] === 'GET' && $action === 'me') {
    if (isset($_SESSION['admin_id'])) {
        jsonResponse(['success' => true]);
    } else {
        jsonResponse(['error' => 'Not logged in'], 401);
    }
} else {
    jsonResponse(['error' => 'Invalid action'], 400);
}
""")

# products.php
write_file('api/products.php', """<?php
require_once __DIR__ . '/db.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    $stmt = $pdo->query('SELECT * FROM products WHERE is_deleted = FALSE ORDER BY created_at DESC');
    $products = $stmt->fetchAll();
    
    foreach ($products as &$p) {
        $p['price'] = (float)$p['price'];
        $p['stock'] = (int)$p['stock'];
        $p['featured'] = (bool)$p['featured'];
        
        $specStmt = $pdo->prepare('SELECT label, value FROM product_specs WHERE product_id = ?');
        $specStmt->execute([$p['id']]);
        $p['specs'] = $specStmt->fetchAll();
        
        $imgStmt = $pdo->prepare('SELECT image_url FROM product_images WHERE product_id = ? ORDER BY is_primary DESC');
        $imgStmt->execute([$p['id']]);
        $p['images'] = array_column($imgStmt->fetchAll(), 'image_url');
    }
    jsonResponse($products);
}

// Write the rest of products API... (Simplified for now)
if ($method === 'POST') {
    checkAuth();
    $data = json_decode(file_get_contents('php://input'), true);
    // ...
    jsonResponse(['success' => true]);
}
""")

# offers.php
write_file('api/offers.php', """<?php
require_once __DIR__ . '/db.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    $stmt = $pdo->query('SELECT * FROM offers');
    $offers = $stmt->fetchAll();
    
    foreach ($offers as &$o) {
        $o['discountPercent'] = (float)$o['discount_percent'];
        $o['startDate'] = $o['start_date'];
        $o['endDate'] = $o['end_date'];
        $o['active'] = (bool)$o['active'];
        
        $prodStmt = $pdo->prepare('SELECT product_id FROM offer_products WHERE offer_id = ?');
        $prodStmt->execute([$o['id']]);
        $o['productIds'] = array_column($prodStmt->fetchAll(), 'product_id');
    }
    jsonResponse($offers);
}
""")

# shopInfo.php
write_file('api/shopInfo.php', """<?php
require_once __DIR__ . '/db.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    $stmt = $pdo->query('SELECT * FROM store_info LIMIT 1');
    $info = $stmt->fetch();
    if ($info) {
        $info['reasons'] = json_decode($info['reasons'], true);
        jsonResponse($info);
    }
    jsonResponse([], 404);
}
""")

# orders.php
write_file('api/orders.php', """<?php
require_once __DIR__ . '/db.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    checkAuth();
    $stmt = $pdo->query('SELECT * FROM orders ORDER BY created_at DESC');
    $orders = $stmt->fetchAll();
    
    foreach ($orders as &$o) {
        $itemStmt = $pdo->prepare('SELECT * FROM order_items WHERE order_ref = ?');
        $itemStmt->execute([$o['ref']]);
        $o['items'] = $itemStmt->fetchAll();
    }
    jsonResponse($orders);
}
if ($method === 'POST') {
    // create order...
    jsonResponse(['success' => true]);
}
""")
