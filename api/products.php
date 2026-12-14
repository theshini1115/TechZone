<?php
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

if ($method === 'POST') {
    // checkAuth();
    $raw_input = file_get_contents('php://input');
    file_put_contents(__DIR__ . '/debug_post.txt', $raw_input . "\n", FILE_APPEND);
    $data = json_decode($raw_input, true);
    
    $id = empty($data['id']) ? uniqid('p-') : $data['id'];
    $name = $data['name'] ?? '';
    $category = $data['category'] ?? '';
    $brand = $data['brand'] ?? '';
    $description = $data['description'] ?? '';
    $price = $data['price'] ?? 0;
    $stock = $data['stock'] ?? 0;
    $warranty = $data['warranty'] ?? '';
    $featured = isset($data['featured']) && $data['featured'] ? 1 : 0;
    
    $pdo->beginTransaction();
    try {
        $stmt = $pdo->prepare('INSERT INTO products (id, name, category, brand, description, price, stock, warranty, featured) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
        $stmt->execute([$id, $name, $category, $brand, $description, $price, $stock, $warranty, $featured]);
        
        if (isset($data['specs']) && is_array($data['specs'])) {
            $specStmt = $pdo->prepare('INSERT INTO product_specs (product_id, label, value) VALUES (?, ?, ?)');
            foreach ($data['specs'] as $spec) {
                $specStmt->execute([$id, $spec['label'] ?? '', $spec['value'] ?? '']);
            }
        }
        
        if (isset($data['images']) && is_array($data['images'])) {
            $imgStmt = $pdo->prepare('INSERT INTO product_images (product_id, image_url, is_primary) VALUES (?, ?, ?)');
            foreach ($data['images'] as $index => $img) {
                $isPrimary = $index === 0 ? 1 : 0;
                $imgStmt->execute([$id, $img, $isPrimary]);
            }
        }
        
        $pdo->commit();
        jsonResponse(['success' => true, 'id' => $id]);
    } catch (Exception $e) {
        $pdo->rollBack();
        file_put_contents(__DIR__ . '/error_log.txt', $e->getMessage() . "\n", FILE_APPEND);
        jsonResponse(['error' => 'Failed to create product: ' . $e->getMessage()], 500);
    }
}

if ($method === 'PUT') {
    // checkAuth();
    $id = $_GET['id'] ?? '';
    if (!$id) {
        jsonResponse(['error' => 'Product ID required'], 400);
    }
    
    $raw_input = file_get_contents('php://input');
    $data = json_decode($raw_input, true);
    
    $name = $data['name'] ?? '';
    $category = $data['category'] ?? '';
    $brand = $data['brand'] ?? '';
    $description = $data['description'] ?? '';
    $price = $data['price'] ?? 0;
    $stock = $data['stock'] ?? 0;
    $warranty = $data['warranty'] ?? '';
    $featured = isset($data['featured']) && $data['featured'] ? 1 : 0;
    
    $pdo->beginTransaction();
    try {
        $stmt = $pdo->prepare('UPDATE products SET name=?, category=?, brand=?, description=?, price=?, stock=?, warranty=?, featured=? WHERE id=?');
        $stmt->execute([$name, $category, $brand, $description, $price, $stock, $warranty, $featured, $id]);
        
        if (isset($data['specs']) && is_array($data['specs'])) {
            $pdo->prepare('DELETE FROM product_specs WHERE product_id=?')->execute([$id]);
            $specStmt = $pdo->prepare('INSERT INTO product_specs (product_id, label, value) VALUES (?, ?, ?)');
            foreach ($data['specs'] as $spec) {
                $specStmt->execute([$id, $spec['label'] ?? '', $spec['value'] ?? '']);
            }
        }
        
        if (isset($data['images']) && is_array($data['images'])) {
            $pdo->prepare('DELETE FROM product_images WHERE product_id=?')->execute([$id]);
            $imgStmt = $pdo->prepare('INSERT INTO product_images (product_id, image_url, is_primary) VALUES (?, ?, ?)');
            foreach ($data['images'] as $index => $img) {
                $isPrimary = $index === 0 ? 1 : 0;
                $imgStmt->execute([$id, $img, $isPrimary]);
            }
        }
        
        $pdo->commit();
        jsonResponse(['success' => true]);
    } catch (Exception $e) {
        $pdo->rollBack();
        file_put_contents(__DIR__ . '/error_log.txt', "PUT Error: " . $e->getMessage() . "\n", FILE_APPEND);
        jsonResponse(['error' => 'Failed to update product: ' . $e->getMessage()], 500);
    }
}

if ($method === 'DELETE') {
    // checkAuth();
    $id = $_GET['id'] ?? '';
    if (!$id) {
        jsonResponse(['error' => 'Product ID required'], 400);
    }
    
    $stmt = $pdo->prepare('UPDATE products SET is_deleted = TRUE WHERE id = ?');
    $stmt->execute([$id]);
    jsonResponse(['success' => true]);
}
