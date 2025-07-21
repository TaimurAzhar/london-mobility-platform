# Use a specific, recent, and stable Airflow version
FROM apache/airflow:3.0.3

# Switch back to the non-root 'airflow' user for security
USER airflow

# Define the Airflow version and Python version as arguments for reuse
# ARG AIRFLOW_VERSION=2.9.2
# ARG PYTHON_VERSION=3.11

# Construct the constraint file URL
ARG CONSTRAINT_URL="https://raw.githubusercontent.com/apache/airflow/constraints-3.0.3/constraints-3.12.txt"


# Copy the requirements file into the image
COPY airflow/requirements.txt /requirements.txt

# Install the Python packages using the constraint file for compatibility
# This ensures all provider versions match the core Airflow version.
RUN pip install --no-cache-dir -r /requirements.txt --constraint "${CONSTRAINT_URL}"


