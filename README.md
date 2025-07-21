# london-mobility-platform
A personal project to create an end-to-end data platform that ingests real-time public transit data and static schedule information to create a data warehouse for analyzing system performance, predicting delays, and visualizing fleet activity. The entire platform is automated, monitored, and deployed using CI/CD practices.


Data Sources:
Real-time Stream: A city's public transit GTFS-Realtime feed. This is a streaming data source (often Protobuf or JSON) that provides live vehicle positions, trip updates, and alerts. .
Static Schemas: The corresponding GTFS static data. This is a collection of CSV files (usually in a zip file) that defines routes, stops, trips, and schedules. relational, structured data.
Third-Party API: A weather API (like OpenWeatherMap) to enrich the data. pull historical or current weather data for a given location and time to see its impact on transit performance.
Flat File: A public holiday calendar (CSV) for London.
