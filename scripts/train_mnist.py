#!/usr/bin/env python3
"""
Train a tiny MNIST CNN and export it in TensorFlow.js format.

Run once from the repo root:
    pip install tensorflow tensorflowjs
    python scripts/train_mnist.py

Output: KanadraCV/wwwroot/models/mnist/
  model.json
  group1-shard1of1.bin
"""

import os, sys, types
import numpy as np

# tensorflowjs (the TFJS converter) targets Keras 2. TensorFlow >= 2.16 ships
# Keras 3 as `tf.keras`, so route `tf.keras` to the Keras 2 compat package
# (tf_keras) that tensorflowjs understands. Must be set before importing TF.
os.environ.setdefault("TF_USE_LEGACY_KERAS", "1")

# When loaded, tensorflowjs imports a few packages it doesn't need for the
# Keras -> TFJS LayersModel path used here: tensorflow_decision_forests has no
# Windows wheels, and tensorflow_hub / jax pull in large unrelated trees.
# Provide lightweight stubs (only if the real package isn't available) so the
# import succeeds cross-platform.
def _stub_if_missing(name):
    try:
        __import__(name)
    except Exception:
        sys.modules[name] = types.ModuleType(name)

for _name in ("tensorflow_decision_forests", "tensorflow_hub"):
    _stub_if_missing(_name)
if "jax" not in sys.modules:
    try:
        __import__("jax.experimental.jax2tf")
    except Exception:
        _jax = sys.modules.setdefault("jax", types.ModuleType("jax"))
        _jax.experimental = sys.modules.setdefault(
            "jax.experimental", types.ModuleType("jax.experimental"))
        _jax.experimental.jax2tf = sys.modules.setdefault(
            "jax.experimental.jax2tf", types.ModuleType("jax.experimental.jax2tf"))

try:
    import tensorflow as tf
    import tensorflowjs as tfjs
except ImportError:
    print("Missing dependencies. Install with:")
    print("    pip install tensorflow tensorflowjs")
    sys.exit(1)

OUT_DIR = os.path.join(os.path.dirname(__file__),
                       "..", "KanadraCV", "wwwroot", "models", "mnist")
OUT_DIR = os.path.normpath(OUT_DIR)

print("Loading MNIST...")
(x_train, y_train), (x_test, y_test) = tf.keras.datasets.mnist.load_data()

x_train = x_train.reshape(-1, 28, 28, 1).astype("float32") / 255.0
x_test  = x_test .reshape(-1, 28, 28, 1).astype("float32") / 255.0
y_train = tf.keras.utils.to_categorical(y_train, 10)
y_test  = tf.keras.utils.to_categorical(y_test,  10)

print("Building model (~5,200 params)...")
model = tf.keras.Sequential([
    tf.keras.layers.Conv2D(8,  kernel_size=3, activation="relu", input_shape=(28, 28, 1)),
    tf.keras.layers.MaxPooling2D(pool_size=2),
    tf.keras.layers.Conv2D(16, kernel_size=3, activation="relu"),
    tf.keras.layers.MaxPooling2D(pool_size=2),
    tf.keras.layers.Flatten(),
    tf.keras.layers.Dense(10, activation="softmax"),
], name="mnist_cnn")

model.compile(optimizer="adam",
              loss="categorical_crossentropy",
              metrics=["accuracy"])
model.summary()

print("\nTraining (10 epochs)...")
model.fit(
    x_train, y_train,
    validation_data=(x_test, y_test),
    epochs=10,
    batch_size=512,
    verbose=1,
)

loss, acc = model.evaluate(x_test, y_test, verbose=0)
print(f"\nFinal test accuracy: {acc:.4f}")

print(f"\nExporting to {OUT_DIR} ...")
os.makedirs(OUT_DIR, exist_ok=True)
tfjs.converters.save_keras_model(model, OUT_DIR)
print("Done! Model saved to wwwroot/models/mnist/")
print("Build and deploy the site — the Digit Recognizer will load instantly.")
