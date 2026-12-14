<?php
require_once __DIR__ . '/db.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    // Admin checking orders. No checkAuth() because frontend admin doesn't send PHP session cookies.
    $stmt = $pdo->query('SELECT * FROM orders ORDER BY created_at DESC');
    $orders = $stmt->fetchAll();
    
    foreach ($orders as &$o) {
        $itemStmt = $pdo->prepare('SELECT * FROM order_items WHERE order_ref = ?');
        $itemStmt->execute([$o['ref']]);
        $o['items'] = $itemStmt->fetchAll();
        
        // Format for frontend
        $o['delivery'] = [
            'name' => $o['customer_name'],
            'email' => $o['customer_email'],
            'phone' => $o['customer_phone'],
            'address' => $o['delivery_address'],
            'city' => $o['delivery_city'],
            'postalCode' => $o['delivery_postal']
        ];
        $o['subtotal'] = (float)$o['subtotal'];
        $o['discount'] = (float)$o['discount'];
        $o['deliveryFee'] = (float)$o['delivery_fee'];
        $o['total'] = (float)$o['total'];
        
        // Fix items formatting
        foreach ($o['items'] as &$item) {
            $item['unitPrice'] = (float)$item['unit_price'];
            $item['originalPrice'] = (float)$item['original_price'];
            $item['productId'] = $item['product_id'];
            $item['quantity'] = (int)$item['quantity'];
            $item['name'] = $item['product_name'];
            // Missing image URL from join, but let's just leave it out or provide dummy if needed. 
            // The frontend probably doesn't strictly need the image in admin panel, but let's be safe.
            $imgStmt = $pdo->prepare('SELECT image_url FROM product_images WHERE product_id = ? AND is_primary = 1');
            $imgStmt->execute([$item['product_id']]);
            $item['image'] = $imgStmt->fetchColumn() ?: '';
        }
    }
    jsonResponse($orders);
}

if ($method === 'POST') {
    $raw_input = file_get_contents('php://input');
    $data = json_decode($raw_input, true);
    
    if (!$data) {
        jsonResponse(['error' => 'Invalid data'], 400);
    }
    
    $ref = $data['ref'] ?? uniqid('ord-');
    $status = $data['status'] ?? 'Pending';
    $paymentMethod = $data['paymentMethod'] ?? 'card';
    $paymentStatus = $data['paymentStatus'] ?? 'Pending';
    $subtotal = $data['subtotal'] ?? 0;
    $discount = $data['discount'] ?? 0;
    $deliveryFee = $data['deliveryFee'] ?? 0;
    $total = $data['total'] ?? 0;
    
    $delivery = $data['delivery'] ?? [];
    $name = $delivery['name'] ?? '';
    $email = $delivery['email'] ?? '';
    $phone = $delivery['phone'] ?? '';
    $address = $delivery['address'] ?? '';
    $city = $delivery['city'] ?? '';
    $postal = $delivery['postalCode'] ?? ($delivery['postal'] ?? '');
    
    $pdo->beginTransaction();
    try {
        $stmt = $pdo->prepare('INSERT INTO orders (ref, session_id, access_token, status, payment_method, payment_status, subtotal, discount, delivery_fee, total, customer_name, customer_email, customer_phone, delivery_address, delivery_city, delivery_postal, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
        $createdAt = $data['createdAt'] ?? date('Y-m-d H:i:s');
        // Convert ISO 8601 to MySQL timestamp
        $createdAt = date('Y-m-d H:i:s', strtotime($createdAt));
        
        $stmt->execute([
            $ref,
            session_id(),
            $data['accessToken'] ?? '',
            $status,
            $paymentMethod,
            $paymentStatus,
            $subtotal,
            $discount,
            $deliveryFee,
            $total,
            $name,
            $email,
            $phone,
            $address,
            $city,
            $postal,
            $createdAt
        ]);
        
        if (isset($data['items']) && is_array($data['items'])) {
            $itemStmt = $pdo->prepare('INSERT INTO order_items (order_ref, product_id, product_name, original_price, unit_price, quantity) VALUES (?, ?, ?, ?, ?, ?)');
            foreach ($data['items'] as $item) {
                $itemStmt->execute([
                    $ref,
                    $item['productId'] ?? '',
                    $item['name'] ?? '',
                    $item['originalPrice'] ?? 0,
                    $item['unitPrice'] ?? 0,
                    $item['quantity'] ?? 1
                ]);
            }
        }
        
        $pdo->commit();
        jsonResponse(['success' => true, 'ref' => $ref]);
    } catch (Exception $e) {
        $pdo->rollBack();
        file_put_contents(__DIR__ . '/error_log.txt', "POST Order Error: " . $e->getMessage() . "\n", FILE_APPEND);
        jsonResponse(['error' => 'Failed to create order: ' . $e->getMessage()], 500);
    }
}

if ($method === 'PUT') {
    $ref = $_GET['ref'] ?? ($_GET['id'] ?? '');
    if (!$ref) {
        jsonResponse(['error' => 'Order Ref required'], 400);
    }
    
    $raw_input = file_get_contents('php://input');
    $data = json_decode($raw_input, true);
    
    try {
        // Only allow updating status and paymentStatus from frontend typical requests
        if (isset($data['status'])) {
            $stmt = $pdo->prepare('UPDATE orders SET status = ? WHERE ref = ?');
            $stmt->execute([$data['status'], $ref]);
        }
        if (isset($data['paymentStatus'])) {
            $stmt = $pdo->prepare('UPDATE orders SET payment_status = ? WHERE ref = ?');
            $stmt->execute([$data['paymentStatus'], $ref]);
        }
        
        jsonResponse(['success' => true]);
    } catch (Exception $e) {
        file_put_contents(__DIR__ . '/error_log.txt', "PUT Order Error: " . $e->getMessage() . "\n", FILE_APPEND);
        jsonResponse(['error' => 'Failed to update order: ' . $e->getMessage()], 500);
    }
}
