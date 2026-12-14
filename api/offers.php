<?php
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

if ($method === 'POST') {
    // checkAuth();
    $raw_input = file_get_contents('php://input');
    $data = json_decode($raw_input, true);
    
    $id = empty($data['id']) ? uniqid('o-') : $data['id'];
    $title = $data['title'] ?? '';
    $description = $data['description'] ?? '';
    $discount_percent = isset($data['discountPercent']) ? (float)$data['discountPercent'] : 0;
    $start_date = $data['startDate'] ?? date('Y-m-d');
    $end_date = $data['endDate'] ?? date('Y-m-d');
    $active = isset($data['active']) && $data['active'] ? 1 : 0;
    
    $pdo->beginTransaction();
    try {
        $stmt = $pdo->prepare('INSERT INTO offers (id, title, description, discount_percent, start_date, end_date, active) VALUES (?, ?, ?, ?, ?, ?, ?)');
        $stmt->execute([$id, $title, $description, $discount_percent, $start_date, $end_date, $active]);
        
        if (isset($data['productIds']) && is_array($data['productIds'])) {
            $prodStmt = $pdo->prepare('INSERT INTO offer_products (offer_id, product_id) VALUES (?, ?)');
            foreach ($data['productIds'] as $pid) {
                $prodStmt->execute([$id, $pid]);
            }
        }
        
        $pdo->commit();
        jsonResponse(['success' => true, 'id' => $id]);
    } catch (Exception $e) {
        $pdo->rollBack();
        file_put_contents(__DIR__ . '/error_log.txt', "POST Offer Error: " . $e->getMessage() . "\n", FILE_APPEND);
        jsonResponse(['error' => 'Failed to create offer: ' . $e->getMessage()], 500);
    }
}

if ($method === 'PUT') {
    // checkAuth();
    $id = $_GET['id'] ?? '';
    if (!$id) {
        jsonResponse(['error' => 'Offer ID required'], 400);
    }
    
    $raw_input = file_get_contents('php://input');
    $data = json_decode($raw_input, true);
    
    $title = $data['title'] ?? '';
    $description = $data['description'] ?? '';
    $discount_percent = isset($data['discountPercent']) ? (float)$data['discountPercent'] : 0;
    $start_date = $data['startDate'] ?? date('Y-m-d');
    $end_date = $data['endDate'] ?? date('Y-m-d');
    $active = isset($data['active']) && $data['active'] ? 1 : 0;
    
    $pdo->beginTransaction();
    try {
        $stmt = $pdo->prepare('UPDATE offers SET title=?, description=?, discount_percent=?, start_date=?, end_date=?, active=? WHERE id=?');
        $stmt->execute([$title, $description, $discount_percent, $start_date, $end_date, $active, $id]);
        
        if (isset($data['productIds']) && is_array($data['productIds'])) {
            $pdo->prepare('DELETE FROM offer_products WHERE offer_id=?')->execute([$id]);
            $prodStmt = $pdo->prepare('INSERT INTO offer_products (offer_id, product_id) VALUES (?, ?)');
            foreach ($data['productIds'] as $pid) {
                $prodStmt->execute([$id, $pid]);
            }
        }
        
        $pdo->commit();
        jsonResponse(['success' => true]);
    } catch (Exception $e) {
        $pdo->rollBack();
        file_put_contents(__DIR__ . '/error_log.txt', "PUT Offer Error: " . $e->getMessage() . "\n", FILE_APPEND);
        jsonResponse(['error' => 'Failed to update offer: ' . $e->getMessage()], 500);
    }
}

if ($method === 'DELETE') {
    // checkAuth();
    $id = $_GET['id'] ?? '';
    if (!$id) {
        jsonResponse(['error' => 'Offer ID required'], 400);
    }
    
    try {
        // Real delete since offers table doesn't have an is_deleted column
        $stmt = $pdo->prepare('DELETE FROM offers WHERE id = ?');
        $stmt->execute([$id]);
        jsonResponse(['success' => true]);
    } catch (Exception $e) {
        file_put_contents(__DIR__ . '/error_log.txt', "DELETE Offer Error: " . $e->getMessage() . "\n", FILE_APPEND);
        jsonResponse(['error' => 'Failed to delete offer: ' . $e->getMessage()], 500);
    }
}
